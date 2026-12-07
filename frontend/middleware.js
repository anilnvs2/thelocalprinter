// TEMPORARY 404 - sirf is file ko delete karke hatana hai
const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>404 | Page Not Found</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    background: #000;
    color: #fff;
    font-family: Inter, Arial, sans-serif;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
  }
  h1 { font-size: 7rem; font-weight: 800; letter-spacing: 4px; }
  p { margin-top: 8px; color: #999; font-size: 1.1rem; }
  a { margin-top: 24px; color: #666; text-decoration: none; font-size: 0.9rem; }
</style>
</head>
<body>
  <h1>404</h1>
  <p>Page not found</p>
  <a href="#">The Local Printer</a>
</body>
</html>`;

export function middleware() {
  return new Response(html, {
    status: 404,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.png).*)'],
};
