import { createServer } from 'vite';

async function start() {
  const server = await createServer({
    root: process.cwd(),
    server: {
      port: 5173,
      host: '0.0.0.0',
    },
  });
  await server.listen();
  console.log('LAST STEP Vite dev server running at:');
  server.printUrls();
  
  // Keep process alive
  process.stdin.resume();
}

start().catch((err) => {
  console.error('Failed to start Vite dev server:', err);
  process.exit(1);
});
