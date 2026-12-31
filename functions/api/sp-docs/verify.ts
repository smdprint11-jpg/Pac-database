import type { PagesContext } from '../_types';
import { handleVerifyOptions, handleVerifyRequest } from '../_verify';

export async function onRequestOptions(context: PagesContext) {
  return handleVerifyOptions(context.request, context.env);
}

export async function onRequestPost(context: PagesContext) {
  return handleVerifyRequest(context.request, context.env, 'sp-docs');
}

export async function onRequestPatch(context: PagesContext) {
  return handleVerifyRequest(context.request, context.env, 'sp-docs');
}

export async function onRequestPut(context: PagesContext) {
  return handleVerifyRequest(context.request, context.env, 'sp-docs');
}
