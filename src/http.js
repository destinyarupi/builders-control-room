'use strict';

const MAX_BODY = 512 * 1024;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > max) {
        reject(new HttpError(413, 'Too large'));
        req.pause();
        return;
      }
      chunks.push(chunk);
    });
    req.on('error', reject);
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

async function readJson(req, max = MAX_BODY) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'Send JSON');
  const body = (await readBody(req, max)).toString('utf8');
  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, 'That is not valid JSON');
  }
}

async function readForm(req) {
  if (!/^application\/x-www-form-urlencoded\b/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'Send a form');
  return new URLSearchParams((await readBody(req, MAX_BODY)).toString('utf8'));
}

async function readObject(req) {
  const body = await readJson(req);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Send one JSON object');
  return body;
}

function sendJson(res, status, body, headers) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

module.exports = { HttpError, readBody, readJson, readForm, readObject, sendJson };
