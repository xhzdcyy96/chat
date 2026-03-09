import http from 'http';
import fs from 'fs';
import path from 'path';
import { WebSocketServer } from 'ws';

// 消息存储文件路径
const MESSAGE_STORAGE_FILE = path.join(process.cwd(), 'messages.json');

// 创建HTTP服务器
const server = http.createServer((req, res) => {
  // 静态文件服务
  const filePath = path.join(process.cwd(), req.url === '/' ? 'index.html' : req.url);
  const extname = path.extname(filePath);
  
  const contentType = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.svg': 'image/svg+xml'
  }[extname] || 'application/octet-stream';
  
  // 处理src目录下的文件
  if (req.url.startsWith('/src/')) {
    const srcFilePath = path.join(process.cwd(), req.url);
    if (fs.existsSync(srcFilePath)) {
      fs.readFile(srcFilePath, (err, content) => {
        if (err) {
          res.writeHead(500);
          res.end('Server error');
        } else {
          res.writeHead(200, { 'Content-Type': contentType });
          res.end(content, 'utf-8');
        }
      });
      return;
    }
  }
  
  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404);
        res.end('File not found');
      } else {
        res.writeHead(500);
        res.end('Server error');
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
});

// 从文件加载消息历史
function loadMessages() {
  try {
    if (fs.existsSync(MESSAGE_STORAGE_FILE)) {
      const data = fs.readFileSync(MESSAGE_STORAGE_FILE, 'utf-8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error loading messages:', error);
  }
  return [];
}

// 保存消息到文件
function saveMessages(messages) {
  try {
    fs.writeFileSync(MESSAGE_STORAGE_FILE, JSON.stringify(messages, null, 2));
  } catch (error) {
    console.error('Error saving messages:', error);
  }
}

// 创建WebSocket服务器
const wss = new WebSocketServer({ server });

// 存储所有连接的客户端
const clients = [];

// 存储消息历史
const messages = loadMessages();

// 监听WebSocket连接
wss.on('connection', (ws) => {
  // 临时用户名，等待客户端发送
  let username = `用户${Math.floor(Math.random() * 1000)}`;
  const client = { ws, username };
  clients.push(client);
  
  // 发送历史消息给新连接的客户端
  messages.forEach(message => {
    ws.send(JSON.stringify(message));
  });
  
  // 发送欢迎消息
  const welcomeMessage = {
    sender: '系统',
    content: '欢迎来到在线聊天室！请设置您的用户名。',
    isUser: false,
    timestamp: Date.now()
  };
  ws.send(JSON.stringify(welcomeMessage));
  
  // 广播新用户加入消息（使用临时用户名）
  const joinMessage = {
    sender: '系统',
    content: `${username} 加入了聊天室`,
    isUser: false,
    timestamp: Date.now()
  };
  broadcast(joinMessage);
  
  // 监听消息
  ws.on('message', (message) => {
    console.log('Received message:', message);
    try {
      const parsedMessage = JSON.parse(message);
      console.log('Parsed message:', parsedMessage);
      
      // 处理用户名设置
      if (parsedMessage.type === 'username' && parsedMessage.username) {
        const oldUsername = username;
        username = parsedMessage.username;
        client.username = username;
        
        // 广播用户名变更消息
        const usernameChangeMessage = {
          sender: '系统',
          content: `${oldUsername} 更名为 ${username}`,
          isUser: false,
          timestamp: Date.now()
        };
        broadcast(usernameChangeMessage);
        
        return;
      }
      
      // 处理撤回消息
      if (parsedMessage.type === 'retract' && parsedMessage.timestamp) {
        console.log('Received retract request:', parsedMessage);
        // 简化查找逻辑，只根据timestamp查找消息
        const messageIndex = messages.findIndex(msg => msg.timestamp === parsedMessage.timestamp);
        console.log('Message index found:', messageIndex);
        if (messageIndex !== -1) {
          // 标记消息为已撤回
          messages[messageIndex].isRetracted = true;
          console.log('Message marked as retracted:', messages[messageIndex]);
          // 保存到文件
          saveMessages(messages);
          // 广播撤回消息给所有客户端
          const retractMessage = {
            type: 'retract',
            timestamp: parsedMessage.timestamp
          };
          console.log('Broadcasting retract message:', retractMessage);
          broadcast(retractMessage);
        } else {
          console.log('Message not found');
        }
        return;
      }
      
      // 处理聊天消息
      if (parsedMessage.content || parsedMessage.image) {
        const chatMessage = {
          sender: username,
          content: parsedMessage.content,
          image: parsedMessage.image,
          isUser: true,
          isRetracted: false,
          timestamp: Date.now()
        };
        
        // 存储消息
        messages.push(chatMessage);
        if (messages.length > 100) {
          messages.shift();
        }
        // 保存消息到文件
        saveMessages(messages);
        
        // 广播消息给所有客户端
        clients.forEach(client => {
          if (client.ws.readyState === 1) { // WebSocket.OPEN
            const messageForClient = {
              ...chatMessage,
              isUser: client.username === username
            };
            client.ws.send(JSON.stringify(messageForClient));
          }
        });
      }
      
      // 处理聊天消息时的模拟回复
      if (parsedMessage.content || parsedMessage.image) {
        // 模拟其他用户回复
        setTimeout(() => {
          const responses = [
            '你好！',
            '这个聊天室真不错！',
            '今天天气真好。',
            '你在做什么呢？',
            '很高兴认识你！'
          ];
          const randomResponse = responses[Math.floor(Math.random() * responses.length)];
          const otherUser = `用户${Math.floor(Math.random() * 1000)}`;
          const responseMessage = {
            sender: otherUser,
            content: randomResponse,
            isRetracted: false,
            timestamp: Date.now()
          };
          messages.push(responseMessage);
          if (messages.length > 100) {
            messages.shift();
          }
          // 保存消息到文件
          saveMessages(messages);
          // 广播模拟回复给所有客户端，确保显示为其他用户的消息
          clients.forEach(client => {
            if (client.ws.readyState === 1) { // WebSocket.OPEN
              const messageForClient = {
                ...responseMessage,
                isUser: false // 模拟回复始终显示为其他用户的消息
              };
              client.ws.send(JSON.stringify(messageForClient));
            }
          });
        }, 1000);
      }
    } catch (error) {
      console.error('Error parsing message:', error);
    }
  });
  
  // 监听连接关闭
  ws.on('close', () => {
    const index = clients.findIndex(client => client.ws === ws);
    if (index !== -1) {
      const leavingUser = clients[index].username;
      clients.splice(index, 1);
      
      // 广播用户离开消息
      const leaveMessage = {
        sender: '系统',
        content: `${leavingUser} 离开了聊天室`,
        isUser: false,
        timestamp: Date.now()
      };
      broadcast(leaveMessage);
    }
  });
});

// 广播消息给所有客户端
function broadcast(message) {
  clients.forEach(client => {
    if (client.ws.readyState === 1) { // WebSocket.OPEN
      client.ws.send(JSON.stringify(message));
    }
  });
}

// 启动服务器
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});