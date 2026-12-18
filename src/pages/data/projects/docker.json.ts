import fs from 'node:fs/promises';
import path from 'node:path';
import type { APIRoute } from 'astro';

export const prerender = true;

export const GET: APIRoute = async () => {
  const sourcePath = path.resolve(process.cwd(), 'public', 'data', 'apps', 'docker.json');
  const body = await fs.readFile(sourcePath, 'utf8');
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8'
    }
  });
};
