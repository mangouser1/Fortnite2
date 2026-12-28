import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Server-side shared Gemini client (API key stays strictly on the server)
function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export type BotTacticType = 'push' | 'flank_left' | 'flank_right' | 'build_cover' | 'retreat' | 'high_ground';

interface BotUnitSnapshot {
  id: string;
  name: string;
  hp: number;
  shield: number;
  x: number;
  y: number;
  z: number;
  alive: boolean;
}

interface PlayerSnapshot {
  hp: number;
  shield: number;
  x: number;
  y: number;
  z: number;
}

interface StrategyRequestBody {
  bots: BotUnitSnapshot[];
  player: PlayerSnapshot;
  buildCount: number;
}

const VALID_TACTICS: BotTacticType[] = [
  'push',
  'flank_left',
  'flank_right',
  'build_cover',
  'retreat',
  'high_ground',
];

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const aiReady = Boolean(getAiClient());
    res.json({ ok: true, geminiReady: aiReady });
  });

  app.post('/api/bot-strategy', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY が設定されていません。Settings > Secrets を確認してください。',
      });
      return;
    }

    const body = req.body as Partial<StrategyRequestBody>;
    if (!body || !Array.isArray(body.bots) || !body.player) {
      res.status(400).json({ error: 'Invalid tactical snapshot payload.' });
      return;
    }

    const aliveBots = body.bots.filter((b) => b && typeof b.id === 'string' && b.alive).slice(0, 6);
    if (aliveBots.length === 0) {
      res.json({ orders: [] });
      return;
    }

    const compactState = {
      player: {
        hp: Math.round(body.player.hp),
        shield: Math.round(body.player.shield),
        x: Math.round(body.player.x * 10) / 10,
        y: Math.round(body.player.y * 10) / 10,
        z: Math.round(body.player.z * 10) / 10,
      },
      bots: aliveBots.map((b) => ({
        id: b.id,
        name: b.name,
        hp: Math.round(b.hp),
        shield: Math.round(b.shield),
        x: Math.round(b.x * 10) / 10,
        y: Math.round(b.y * 10) / 10,
        z: Math.round(b.z * 10) / 10,
      })),
      buildCount: Math.max(0, Math.round(Number(body.buildCount) || 0)),
    };

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are a high-skill Fortnite competitive tactical AI commander for a fast free-for-all build-fight brawl arena. Command aggressive, smart, coordinated bots that build walls, ramp-rush highground, flank enemies, box up to pop mini-shields when cracked (<75 total HP+shield), and pressure weakened opponents. Output strictly valid JSON matching the schema. Bots fight the player AND rival bots. Prefer high_ground or push when healthy, flank_left/flank_right to pinch, build_cover when taking fire or under 85 total HP+shield, and retreat when under 50 total HP+shield.',
        input: `Decide next tactical build-fight order for each alive bot:\n${JSON.stringify(compactState)}`,
        generation_config: {
          thinking_level: 'minimal',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              orders: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    botId: { type: 'string' },
                    tactic: {
                      type: 'string',
                      enum: VALID_TACTICS,
                    },
                    targetId: {
                      type: 'string',
                      description: '"player" or another alive bot id',
                    },
                    callout: {
                      type: 'string',
                      description: 'Very short Japanese tactical callout (max 10 chars)',
                    },
                  },
                  required: ['botId', 'tactic', 'targetId'],
                },
              },
            },
            required: ['orders'],
          },
        },
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'Gemini API returned empty tactical response.' });
        return;
      }

      const parsed = JSON.parse(text) as {
        orders?: Array<{ botId?: string; tactic?: string; targetId?: string; callout?: string }>;
      };
      const orders = Array.isArray(parsed.orders)
        ? parsed.orders
            .filter((o) => o && typeof o.botId === 'string' && VALID_TACTICS.includes(o.tactic as BotTacticType))
            .map((o) => ({
              botId: String(o.botId),
              tactic: o.tactic as BotTacticType,
              targetId: typeof o.targetId === 'string' ? o.targetId : 'player',
              callout: typeof o.callout === 'string' ? o.callout.slice(0, 12) : '',
            }))
        : [];

      res.json({ orders });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini tactical API error';
      res.status(502).json({ error: message });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Creative Arena server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
