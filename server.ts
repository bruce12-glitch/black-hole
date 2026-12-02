import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getServerAi(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function classifyGenieError(err: unknown): { status: number; code: string; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch = raw.match(/\b(400|401|403|404|429|500|502|503)\b/);
  const parsedStatus = statusMatch ? Number(statusMatch[1]) : 500;

  if (
    parsedStatus === 429 ||
    /RESOURCE_EXHAUSTED|quota|FreeTier|billing/i.test(raw)
  ) {
    return {
      status: 429,
      code: 'PAID_KEY_REQUIRED',
      message:
        'Genie 4 requires a billing-enabled API key (FreeTier quota is 0). Add a paid GEMINI_API_KEY in Settings > Secrets to start a live generative world session.',
    };
  }

  if (
    parsedStatus === 401 ||
    parsedStatus === 403 ||
    /PERMISSION_DENIED|API_KEY_INVALID|unauthorized/i.test(raw)
  ) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message:
        'Genie 4 authentication was rejected. Verify that your GEMINI_API_KEY in Settings > Secrets is active and has paid billing enabled.',
    };
  }

  return {
    status: parsedStatus >= 400 && parsedStatus < 600 ? parsedStatus : 500,
    code: 'GENIE_SESSION_FAILED',
    message: raw || 'Unable to start Genie 4 Live Interactions session.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const hasKey = Boolean(
      process.env.GEMINI_API_KEY?.trim() &&
        process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY',
    );
    res.json({
      ok: true,
      genieModel: 'models/genie-4',
      apiKeyPresent: hasKey,
    });
  });

  app.post('/api/genie/session', async (_req, res) => {
    const serverAi = getServerAi();
    if (!serverAi) {
      res.status(403).json({
        code: 'API_KEY_MISSING',
        error:
          'No GEMINI_API_KEY is configured on the server. Genie 4 requires a paid API key configured in Settings > Secrets.',
      });
      return;
    }

    try {
      const interaction = await serverAi.interactions.create({
        model: 'models/genie-4',
        api_version: 'v1beta',
      });
      const tokenResp = await serverAi.interactions.authTokens.create(
        interaction.id,
        { api_version: 'v1beta' },
      );

      res.json({
        interactionId: interaction.id,
        authToken: tokenResp.auth_token,
        maxDurationSeconds: 120,
      });
    } catch (err) {
      const info = classifyGenieError(err);
      res.status(info.status).json({
        code: info.code,
        error: info.message,
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Eventide Reach server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
