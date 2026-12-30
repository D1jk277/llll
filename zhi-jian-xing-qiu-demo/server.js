const http = require('http');
const fs = require('fs');
const path = require('path');

const port = process.env.PORT || 3000;
const file = path.join(__dirname, 'index.html');

http.createServer((req, res) => {
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Server error');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(data);
  });
}).listen(port, () => {
  console.log(`Listening on ${port}`);
});
