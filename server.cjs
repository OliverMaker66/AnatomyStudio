const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const site = path.join(__dirname, 'site')
const types = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.txt':'text/plain; charset=utf-8',
  '.svg':'image/svg+xml', '.webp':'image/webp'
}

function createServer() {
  return http.createServer((req, res) => {
    if (!['GET','HEAD'].includes(req.method)) return res.writeHead(405).end()
    let name
    try {
      name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    } catch {
      return res.writeHead(400).end()
    }
    if (name === '/') name = '/index.html'
    if (/[:\\\0]/.test(name)) return res.writeHead(400).end()
    const file = path.resolve(site, '.' + name)
    if (!file.startsWith(site + path.sep)) return res.writeHead(403).end()
    fs.stat(file, (error, stat) => {
      if (error || !stat.isFile()) return res.writeHead(404).end()
      res.writeHead(200, {
        'Content-Type': types[path.extname(file)] || 'application/octet-stream',
        'Content-Length': stat.size,
        'Cache-Control': file.endsWith('.pack') ? 'public, max-age=31536000, immutable' : 'no-cache'
      })
      if (req.method === 'HEAD') return res.end()
      const input = fs.createReadStream(file)
      res.once('close', () => input.destroy())
      input.on('error', () => res.destroy()).pipe(res)
    })
  })
}

module.exports = { createServer }
if (require.main === module) {
  const port = Number(process.env.PORT || 48128)
  const server = createServer()
  server.listen(port, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + server.address().port + '/'
    console.log('Anatomy Studio   ' + url)
    if (process.platform === 'win32' && process.argv.includes('--open')) {
      require('node:child_process').spawn('explorer.exe', [url], {windowsHide: true})
    }
  })
}
