import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import {
  fetchAndParseProfComments,
  isAllowedMisProfesoresUrl,
} from './api/prof-comments';

function profCommentsDevMiddleware(): Plugin {
  return {
    name: 'optihora-prof-comments-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/prof-comments', async (req, res) => {
        try {
          const parsed = new URL(req.url ?? '', 'http://localhost');
          const profileUrl = parsed.searchParams.get('url') ?? '';

          res.setHeader('Content-Type', 'application/json; charset=utf-8');

          if (!isAllowedMisProfesoresUrl(profileUrl)) {
            res.statusCode = 400;
            res.end(
              JSON.stringify({
                error: 'URL de MisProfesores no permitida',
                comments: [],
              })
            );
            return;
          }

          const payload = await fetchAndParseProfComments(profileUrl);
          res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate');
          res.statusCode = 200;
          res.end(JSON.stringify(payload));
        } catch {
          res.statusCode = 200;
          res.end(JSON.stringify({ comments: [], blocked: true }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), profCommentsDevMiddleware()],
  server: {
    port: 5173,
  },
  build: {
    target: 'es2020',
  },
});
