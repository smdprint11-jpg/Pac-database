import type { PagesContext } from '../../_types';
import { handleVerifyOptions, handleVerifyRequest } from '../../_verify';

export async function onRequestOptions(context: PagesContext) {
  return handleVerifyOptions(context.request, context.env);
}

export async function onRequestPost(context: PagesContext) {
  const id = String(context.params?.id || '').trim();
  return handleVerifyRequest(context.request, context.env, 'sp-docs', id);
}

export async function onRequestPatch(context: PagesContext) {
  const id = String(context.params?.id || '').trim();
  return handleVerifyRequest(context.request, context.env, 'sp-docs', id);
}

export async function onRequestPut(context: PagesContext) {
  const id = String(context.params?.id || '').trim();
  return handleVerifyRequest(context.request, context.env, 'sp-docs', id);
}
