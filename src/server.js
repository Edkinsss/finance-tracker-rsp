import { createApp } from './app.js';
import { loadConfig } from './config.js';

try {
  const config = loadConfig();
  const server = createApp(config);
  server.on('error', (error) => {
    console.error(JSON.stringify({ event: 'server_error', message: error.message }));
    process.exitCode = 1;
  });
  server.listen(config.port, config.host, () => {
    console.log(JSON.stringify({ event: 'started', ...config }));
  });

  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, () => {
      console.log(JSON.stringify({ event: 'shutdown', signal }));
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(1), 8000).unref();
    });
  }
} catch (error) {
  console.error(JSON.stringify({ event: 'configuration_error', message: error.message }));
  process.exitCode = 1;
}
