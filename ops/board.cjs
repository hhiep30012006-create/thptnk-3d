'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

// A separate loopback listener. The game web server never routes these paths.
function startBoard(port, getStats) {
  if (!port) return;
  if (!Number.isInteger(port) || port<1 || port>65535) {
    console.warn('[GameOps] Cổng bảng theo dõi không hợp lệ.');
    return;
  }
  const address='127.0.0.1:'+port;
  const board=http.createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    if(req.headers.host!==address || req.method!=='GET' || req.headers['sec-fetch-site']==='cross-site') {
      res.writeHead(403); res.end(); return;
    }
    if(req.url==='/stats'){
      res.writeHead(200,{'Content-Type':'application/json'});
      res.end(JSON.stringify(getStats()));
      return;
    }
    const file = req.url==='/' ? 'panel.html' : req.url==='/panel.js' ? 'panel.js' : null;
    if(!file){res.writeHead(404);res.end();return;}
    fs.readFile(path.join(__dirname,file),(error,content)=>{
      if(error){res.writeHead(500);res.end();return;}
      res.writeHead(200,{'Content-Type':(file.endsWith('js')?'text/javascript':'text/html')+'; charset=utf-8'});
      res.end(content);
    });
  });
  board.on('error',()=>console.warn('[GameOps] Không mở được bảng theo dõi trên máy này.'));
  board.listen(port,'127.0.0.1',()=>console.log('[GameOps] http://'+address+'/'));
  return board;
}
module.exports={startBoard};
