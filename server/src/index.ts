import { assertProductionSecrets, loadConfig } from './config/env.js';
import { createDatabase } from './config/database.js';
import { createProductionApp } from './app.js';

const config = loadConfig();
assertProductionSecrets(config);

const db = createDatabase(config);
const app = createProductionApp(config, db);

const server = app.listen(config.port, () => {
  const dbState = db.isConfigured() ? 'configured' : 'not configured';
  const authState = config.jwtSecret ? 'configured' : 'not configured';
  console.log(
    `[server] Qless API listening on port ${config.port} (env=${config.nodeEnv}, db=${dbState}, auth=${authState})`,
  );
});

async function shutdown(signal: string): Promise<void> {
  console.log(`[server] received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
