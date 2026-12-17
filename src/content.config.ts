import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const guides = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/guides' }),
  schema: z.object({
    slug: z.string().optional(),
    title: z.string(),
    summary: z.string(),
    category: z.enum(['media', 'selfhost', 'proxy', 'sideload', 'game']),
    difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    minutes: z.number().int().positive(),
    updatedAt: z
      .union([z.string(), z.date()])
      .transform((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v)),
    cover: z.string(),
    aiPrompt: z.string().optional(),
    tags: z.array(z.string()).optional(),
    featured: z.boolean().optional()
  })
});

export const collections = { guides };
