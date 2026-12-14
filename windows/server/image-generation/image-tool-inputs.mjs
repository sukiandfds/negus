import { z } from 'zod';

export const imageProviderOptions = {
  model: z.string().trim().min(1).max(240).optional(),
  quality: z.enum(['auto', 'low', 'medium', 'high', 'xhigh', 'max']).optional(),
  complexity: z.enum(['low', 'medium', 'high']).optional(),
  target_size: z.string().trim().min(1).max(24).optional(),
};

export const imageReferenceIndex = max => z.int().min(1).max(max).optional();

export function imageProviderArgs(input) {
  const { model, quality, complexity, target_size, aspect_source_image_index } = input;
  return { model, quality, complexity, target_size, aspect_source_image_index };
}
