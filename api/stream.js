const net = require('net');

export default function handler(req, res) {
  // 🎯 ТУК СЛАГАТЕ ЖЕЛАНИЯ СТРИЙМ
  const streamUrl = "http://stream.radioextra-bg.net:8000/viva";
  
  try {
    // Автоматично извличане на данните от линка
    const url = new URL(streamUrl);
    const host = url.hostname;
    const port = url.port || (url.protocol === 'https:' ? 443 : 80);
    const path = url.pathname + url.search;

    // Създаваме сурова TCP връзка към динамичния адрес
    const client = net.createConnection({ host: host, port: port }, () => {
      // Изпращаме HTTP/1.1 заявка (максимална съвместимост с MediaCP и Icecast)
      client.write(`GET ${path} HTTP/1.1\r\n`);
      client.write(`Host: ${host}:${port}\r\n`);
      client.write(`User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36\r\n`);
      client.write(`Accept: */*\r\n`);
      client.write(`Connection: close\r\n\r\n`);
    });

    let headersRemoved = false;
    let buffer = Buffer.alloc(0);

    client.on('data', (chunk) => {
      if (!headersRemoved) {
        buffer = Buffer.concat([buffer, chunk]);
        
        let headerEndIndex = buffer.indexOf('\r\n\r\n');
        let delimiterLength = 4;
        
        if (headerEndIndex === -1) {
          headerEndIndex = buffer.indexOf('\n\n');
          delimiterLength = 2;
        }

        // Когато открием края на заглавията на радио сървъра
        if (headerEndIndex !== -1) {
          headersRemoved = true;

          const headerText = buffer.subarray(0, headerEndIndex).toString('ascii');
          
          // Проверка дали стриймът случайно не връща грешка (напр. 404)
          if (headerText.includes("HTTP/1.1 4") || headerText.includes("HTTP/1.0 4")) {
            res.status(404).send("Радио сървърът върна грешка или стриймът не е намерен.");
            client.destroy();
            return;
          }

          // Взимаме оригиналния MIME тип (audio/mpeg, audio/aacp и т.н.)
          const match = headerText.match(/content-type:\s*([^\r\n]+)/i);
          const contentType = match ? match[1].trim() : 'audio/mpeg';

          // Подаваме изчистени заглавия към вашия уеб браузър
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Content-Type', contentType);
          res.setHeader('Connection', 'keep-alive');
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

          // Пускаме първия пакет чиста музика
          const bodyChunk = buffer.subarray(headerEndIndex + delimiterLength);
          if (bodyChunk.length > 0) {
            res.write(bodyChunk);
          }
        }
      } else {
        // Стриймваме в реално време
        res.write(chunk);
      }
    });

    // Поправено: тук вече е правилното име на променливата (client)
    client.on('end', () => {
      res.end();
    });

    client.on('error', (err) => {
      if (!res.headersSent) {
        res.status(500).send("Грешка при връзка със стрийма: " + err.message);
      }
      res.end();
    });

    // Ако потребителят спре плейъра или затвори сайта, затваряме и връзката веднага
    req.on('close', () => {
      client.destroy();
    });

  } catch (error) {
    res.status(500).send("Невалиден URL адрес на радиото: " + error.message);
  }
}