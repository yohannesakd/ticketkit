import http from 'node:http';
import fs from 'node:fs';

const role = process.argv[2] || 'api';
const delayMs = Number(process.env.FIXTURE_READY_DELAY_MS || 0);
const responseDelayMs = Number(process.env.FIXTURE_FRONTEND_RESPONSE_DELAY_MS || 0);
const crash = process.env.FIXTURE_CRASH === '1';
const crashOnceFile = process.env.FIXTURE_CRASH_ONCE_FILE || '';
const msbuildFailure = process.env.FIXTURE_MSBUILD_FAILURE === '1';
const consoleFailure = process.env.FIXTURE_CONSOLE_FAILURE === '1';
const hang = process.env.FIXTURE_HANG === '1' || (role === 'frontend' && process.env.FIXTURE_FRONTEND_HANG === '1');
let crashOnce = false;
if (crashOnceFile) {
  try {
    fs.unlinkSync(crashOnceFile);
    crashOnce = true;
  } catch {
    // The one-shot failure has already been consumed.
  }
}
if (process.env.FIXTURE_IGNORE_TERM === '1') process.on('SIGTERM', () => {});
if (process.env.FIXTURE_ENV_FILE && role === 'api') {
  fs.writeFileSync(process.env.FIXTURE_ENV_FILE, `${JSON.stringify({
    TMPDIR: process.env.TMPDIR || null,
    TMP: process.env.TMP || null,
    TEMP: process.env.TEMP || null,
    TEMPDIR: process.env.TEMPDIR || null,
    TICKETKIT_TMPDIR: process.env.TICKETKIT_TMPDIR || null,
    TICKETKIT_TICKET: process.env.TICKETKIT_TICKET || null,
    TICKETKIT_SERVICE: process.env.TICKETKIT_SERVICE || null,
    argv: process.argv.slice(3),
    FIXTURE_ECHO: process.env.FIXTURE_ECHO || null,
    DIAGNOSTICS_DIR: process.env.DIAGNOSTICS_DIR || null,
    BUILD_MODE: process.env.BUILD_MODE || null,
  })}\n`);
}
const apiUrl = process.env.ASPNETCORE_URLS || '';
const port = Number(new URL(apiUrl || `http://127.0.0.1:${process.env.PORT || 0}`).port || process.env.PORT || 0);
const frontendOrigin = process.env.FRONTEND_BASE_URL || process.env.EnvironmentBaseUrl || process.env.CorsOrigins || '';

if (consoleFailure) {
  console.error('FIXTURE_FATAL: fixture startup error');
}
if (msbuildFailure) {
  console.error('MSBUILD : error MSB4166: Child node exited prematurely');
  console.error('error MSB3883: Unexpected exception while compiling');
} else if (crash || crashOnce) {
  setTimeout(() => process.exit(23), 20);
} else {
  setTimeout(() => {
    const respond = (request, response) => {
      if (hang) return;
      if (process.env.FIXTURE_HEALTH_FILE && fs.existsSync(process.env.FIXTURE_HEALTH_FILE)) {
        response.writeHead(503); response.end('unavailable'); return;
      }
      if (role === 'api' && request.url === '/api/configuration-settings') {
        if (request.headers.origin && frontendOrigin && request.headers.origin !== frontendOrigin) {
          response.writeHead(403); response.end('origin denied'); return;
        }
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(process.env.FIXTURE_API_OBJECT === '1' ? '{}' : '[]');
        return;
      }
      if (role === 'frontend' && request.url === '/') {
        if (process.env.FIXTURE_FRONTEND_REDIRECT === '1') {
          response.writeHead(302, { location: '/login' });
          response.end();
          return;
        }
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end('<!doctype html><title>fixture</title>');
        return;
      }
      response.writeHead(404);
      response.end();
    };
    const server = http.createServer((request, response) => {
      if (role === 'frontend' && responseDelayMs > 0) return setTimeout(() => respond(request, response), responseDelayMs);
      return respond(request, response);
    });
    server.listen(port, '127.0.0.1', () => {
      // FIXTURE_BUILDING shows a build that never completes.
      if (role === 'frontend') console.log(process.env.FIXTURE_BUILDING === '1' ? 'FIXTURE_BUILDING: fixture frontend' : 'FIXTURE_READY: fixture frontend built');
    });
  }, delayMs);
}
