import { z } from 'zod';

export const imageProviderOptions = {
  model: z.string().trim().min(1).max(240).optional(),
  model_policy: z.enum(['saved', 'latest']).optional().describe('默认 saved，使用设置中保存的模型；只有用户明确要求最新模型时才传 latest。'),
  quality: z.enum(['auto', 'low', 'medium', 'high', 'xhigh', 'max']).optional(),
  complexity: z.enum(['low', 'medium', 'high']).optional(),
  target_size: z.string().trim().min(1).max(24).optional(),
};

export const imageReferenceIndex = max => z.int().min(1).max(max).optional();

export function imageProviderArgs(input) {
  const { model, model_policy, quality, complexity, target_size, aspect_source_image_index } = input;
  return { model, model_policy, quality, complexity, target_size, aspect_source_image_index };
}
