import * as cheerio from 'cheerio';
import net from 'node:net';
import { AppError } from '../../middleware/errorHandler.js';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
]);

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    return lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80');
  }
  return false;
}

export function validatePublicHttpUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError('Invalid URL format.', 400);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError('Only HTTP and HTTPS URLs are permitted.', 400);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(hostname) || isPrivateIp(hostname)) {
    throw new AppError('Access to private or local network URLs is not allowed.', 400);
  }

  return parsed;
}

export async function extractTextFromUrl(rawUrl: string): Promise<{
  title: string;
  text: string;
  finalUrl: string;
}> {
  const parsed = validatePublicHttpUrl(rawUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': 'TRENX-SEO-Bot/1.0 (+https://ing-sol.internal)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });

    if (!response.ok) {
      throw new AppError(`Failed to fetch URL (HTTP ${response.status}).`, 502);
    }

    const html = (await response.text()).slice(0, 2_000_000);
    const $ = cheerio.load(html);
    $('script, style, noscript, iframe, svg').remove();

    const title = $('title').first().text().trim() || $('h1').first().text().trim() || parsed.hostname;
    const text = $('body').text().replace(/\s+/g, ' ').trim().slice(0, 18_000);

    if (!text) {
      throw new AppError('No readable text content found at the submitted URL.', 422);
    }

    return { title, text, finalUrl: response.url || parsed.toString() };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('Unable to retrieve content from the submitted URL.', 502);
  } finally {
    clearTimeout(timer);
  }
}
