<template>
  <!-- 用户名设置界面 -->
  <div v-if="!username" class="username-setup">
    <h2>设置用户名</h2>
    <input 
      type="text" 
      v-model="tempUsername" 
      placeholder="请输入用户名"
      @keypress.enter="setUsername"
    />
    <button @click="setUsername">确认</button>
  </div>
  
  <!-- 聊天室界面 -->
  <div v-else class="chat-container">
    <h1>在线聊天室</h1>
    <!-- 本地模式提示 -->
    <div v-if="isLocalMode" class="local-mode-notification">
      📡 无服务器连接，当前使用本地模式
    </div>
    <div class="chat-messages" ref="chatMessages">
      <!-- 系统消息 -->
      <div 
        v-for="message in messages" 
        :key="message.timestamp"
        :class="['message', message.sender === '系统' ? 'system' : message.isUser ? 'user' : 'other']"
        @contextmenu.prevent="showContextMenu($event, message)"
      >
        <div v-if="message.sender !== '系统'" class="sender">{{ message.sender }}</div>
        <div class="content">
          <!-- 显示文本消息 -->
          <div v-if="message.content && !message.image && !message.isRetracted">{{ message.content }}</div>
          <!-- 显示图片消息 -->
          <img v-else-if="message.image && !message.isRetracted" :src="message.image" class="message-image" />
          <!-- 显示撤回消息 -->
          <div v-if="message.isRetracted" class="retracted-message">此消息已撤回</div>
        </div>
      </div>
      
      <!-- 右键菜单 -->
      <div 
        v-if="showMenu" 
        class="context-menu"
        :style="{ left: menuPosition.x + 'px', top: menuPosition.y + 'px' }"
      >
        <div @click="retractMessage(selectedMessage)" class="menu-item">撤回消息</div>
      </div>
    </div>
    <div class="chat-input">
      <input 
        type="text" 
        v-model="messageInput" 
        placeholder="输入消息..."
        @keypress.enter="sendMessage"
      />
      <input 
        type="file" 
        ref="fileInput" 
        accept="image/*" 
        style="display: none" 
        @change="handleImageUpload"
      />
      <button @click="toggleEmojiPicker">
        😊
      </button>
      <button @click="selectImage">
        📷
      </button>
      <button @click="sendMessage">发送</button>
      
      <!-- 表情选择器 -->
      <div v-if="showEmojiPicker" class="emoji-picker">
        <div class="emoji-grid">
          <span 
            v-for="emoji in emojis" 
            :key="emoji"
            class="emoji-item"
            @click="selectEmoji(emoji)"
          >
            {{ emoji }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, watch } from 'vue'

const messageInput = ref('')
const messages = ref([])
const chatMessages = ref(null)
const ws = ref(null)
const username = ref('')
const tempUsername = ref('')
const fileInput = ref(null)
const showEmojiPicker = ref(false)
const showMenu = ref(false)
const menuPosition = ref({ x: 0, y: 0 })
const selectedMessage = ref(null)
const isLocalMode = ref(false)
const emojis = ref([
  '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣',
  '😊', '😇', '🙂', '🙃', '😉', '😌', '😍', '🥰',
  '😘', '😗', '😙', '😚', '😋', '😛', '😝', '😜',
  '🤪', '🤨', '🧐', '🤓', '😎', '🤩', '🥳', '😏',
  '😒', '😞', '😔', '😟', '😕', '🙁', '☹️', '😣',
  '😖', '😫', '😩', '🥺', '😢', '😭', '😤', '😠',
  '😡', '🤬', '🤯', '😳', '🥵', '🥶', '😱', '😨',
  '😰', '😥', '😓', '🤗', '🤔', '🤭', '🤫', '🤥'
])

// 滚动到底部
function scrollToBottom() {
  setTimeout(() => {
    if (chatMessages.value) {
      chatMessages.value.scrollTop = chatMessages.value.scrollHeight
    }
  }, 100)
}

// 监听消息变化，自动滚动到底部并保存到本地存储
watch(messages, () => {
  scrollToBottom()
  if (isLocalMode.value) {
    saveLocalMessages()
  }
}, { deep: true })

// 从本地存储加载消息
function loadLocalMessages() {
  try {
    const storedMessages = localStorage.getItem('chat_messages')
    if (storedMessages) {
      messages.value = JSON.parse(storedMessages)
    }
  } catch (error) {
    console.error('Error loading local messages:', error)
  }
}

// 保存消息到本地存储
function saveLocalMessages() {
  try {
    localStorage.setItem('chat_messages', JSON.stringify(messages.value))
  } catch (error) {
    console.error('Error saving local messages:', error)
  }
}

// 设置用户名
function setUsername() {
  const name = tempUsername.value.trim()
  if (name) {
    username.value = name
    localStorage.setItem('chat_username', name)
    initWebSocket()
  }
}

// 切换表情选择器
function toggleEmojiPicker() {
  showEmojiPicker.value = !showEmojiPicker.value
}

// 选择表情
function selectEmoji(emoji) {
  messageInput.value += emoji
  showEmojiPicker.value = false
}

// 选择图片
function selectImage() {
  fileInput.value.click()
}

// 处理图片上传
function handleImageUpload(event) {
  const file = event.target.files[0]
  if (file) {
    const reader = new FileReader()
    reader.onload = function(e) {
      const imageData = e.target.result
      if (ws.value && ws.value.readyState === WebSocket.OPEN) {
        // WebSocket模式
        ws.value.send(JSON.stringify({ 
          type: 'image', 
          image: imageData 
        }))
      } else {
        // 本地模式
        isLocalMode.value = true
        const localImageMessage = {
          sender: username.value,
          image: imageData,
          isUser: true,
          isRetracted: false,
          timestamp: Date.now()
        }
        messages.value.push(localImageMessage)
        saveLocalMessages()
      }
    }
    reader.readAsDataURL(file)
  }
  // 重置文件输入
  event.target.value = ''
}

// 发送消息
function sendMessage() {
  const content = messageInput.value.trim()
  if (content) {
    if (ws.value && ws.value.readyState === WebSocket.OPEN) {
      // WebSocket模式
      ws.value.send(JSON.stringify({ content }))
      messageInput.value = ''
    } else {
      // 本地模式
      isLocalMode.value = true
      const localMessage = {
        sender: username.value,
        content: content,
        isUser: true,
        isRetracted: false,
        timestamp: Date.now()
      }
      messages.value.push(localMessage)
      saveLocalMessages()
      messageInput.value = ''
    }
  }
}

// 显示右键菜单
function showContextMenu(event, message) {
  console.log('Context menu shown for message:', message)
  // 只有用户自己的消息才能撤回
  if (message.isUser && !message.isRetracted) {
    showMenu.value = true
    menuPosition.value = {
      x: event.clientX,
      y: event.clientY
    }
    selectedMessage.value = message
    console.log('Selected message:', selectedMessage.value)
  }
}

// 点击页面其他地方关闭右键菜单
function closeContextMenu() {
  showMenu.value = false
  selectedMessage.value = null
}

// 撤回消息
function retractMessage(message) {
  console.log("retractMessage called", message)
  if (ws.value && ws.value.readyState === WebSocket.OPEN) {
    // WebSocket模式
    const retractData = {
      type: 'retract', 
      timestamp: message.timestamp 
    }
    console.log("Sending retract request:", retractData)
    ws.value.send(JSON.stringify(retractData))
  } else {
    // 本地模式
    isLocalMode.value = true
    const index = messages.value.findIndex(msg => msg.timestamp === message.timestamp)
    if (index !== -1) {
      messages.value[index].isRetracted = true
      saveLocalMessages()
    }
  }
  showMenu.value = false
  selectedMessage.value = null
}

// 初始化WebSocket连接
function initWebSocket() {
  try {
    ws.value = new WebSocket('ws://localhost:3000')
    
    ws.value.addEventListener('open', () => {
      console.log('WebSocket连接成功')
      isLocalMode.value = false
      // 发送用户名到服务器
      ws.value.send(JSON.stringify({ type: 'username', username: username.value }))
    })
    
    ws.value.addEventListener('message', (event) => {
      try {
        const message = JSON.parse(event.data)
        // 处理撤回消息
        if (message.type === 'retract') {
          const index = messages.value.findIndex(msg => msg.timestamp === message.timestamp)
          if (index !== -1) {
            messages.value[index].isRetracted = true
          }
        } else {
          messages.value.push(message)
        }
      } catch (error) {
        console.error('Error parsing message:', error)
      }
    })
    
    ws.value.addEventListener('close', () => {
      console.log('WebSocket连接关闭')
      isLocalMode.value = true
      messages.value.push({
        sender: '系统',
        content: '连接已断开，已切换到本地模式',
        isUser: false,
        timestamp: Date.now()
      })
      loadLocalMessages()
    })
    
    ws.value.addEventListener('error', (error) => {
      console.error('WebSocket错误:', error)
      isLocalMode.value = true
      messages.value.push({
        sender: '系统',
        content: '连接出错，已切换到本地模式',
        isUser: false,
        timestamp: Date.now()
      })
      loadLocalMessages()
    })
  } catch (error) {
    console.error('WebSocket初始化失败:', error)
    isLocalMode.value = true
    messages.value.push({
      sender: '系统',
      content: 'WebSocket初始化失败，已切换到本地模式',
      isUser: false,
      timestamp: Date.now()
    })
    loadLocalMessages()
  }
}

// 组件挂载时添加全局点击事件监听器
onMounted(() => {
  document.addEventListener('click', closeContextMenu)
  // 从本地存储加载用户名
  const storedUsername = localStorage.getItem('chat_username')
  if (storedUsername) {
    username.value = storedUsername
    initWebSocket()
  }
  // 从本地存储加载消息
  loadLocalMessages()
})

// 组件卸载时清理
onUnmounted(() => {
  if (ws.value) {
    ws.value.close()
  }
  document.removeEventListener('click', closeContextMenu)
  // 保存消息到本地存储
  saveLocalMessages()
})
</script>

<style scoped>
/* 用户名设置界面 */
.username-setup {
  background-color: white;
  border-radius: 8px;
  box-shadow: 0 0 10px rgba(0, 0, 0, 0.1);
  padding: 40px;
  text-align: center;
  max-width: 400px;
  width: 100%;
}

.username-setup h2 {
  color: #4CAF50;
  margin-bottom: 20px;
}

.username-setup input {
  width: 100%;
  padding: 12px;
  border: 1px solid #ddd;
  border-radius: 20px;
  margin-bottom: 20px;
  font-size: 16px;
}

.username-setup button {
  background-color: #4CAF50;
  color: white;
  border: none;
  border-radius: 20px;
  padding: 10px 30px;
  cursor: pointer;
  font-size: 16px;
  transition: background-color 0.3s;
}

.username-setup button:hover {
  background-color: #45a049;
}

.username-setup input:focus {
  outline: none;
  border-color: #4CAF50;
}

/* 聊天室界面 */
.chat-container {
  background-color: white;
  border-radius: 8px;
  box-shadow: 0 0 10px rgba(0, 0, 0, 0.1);
  width: 100%;
  max-width: 600px;
  overflow: hidden;
}

.chat-container h1 {
  background-color: #4CAF50;
  color: white;
  padding: 15px;
  text-align: center;
}

/* 本地模式提示 */
.local-mode-notification {
  background-color: #ff9800;
  color: white;
  padding: 10px;
  text-align: center;
  font-weight: bold;
  font-size: 14px;
  border-bottom: 2px solid #f57c00;
  animation: pulse 2s infinite;
}

@keyframes pulse {
  0% {
    opacity: 1;
  }
  50% {
    opacity: 0.8;
  }
  100% {
    opacity: 1;
  }
}

.chat-messages {
  height: 400px;
  overflow-y: auto;
  padding: 20px;
  border-bottom: 1px solid #ddd;
}

.message {
  margin-bottom: 15px;
  padding: 10px 15px;
  border-radius: 18px;
  max-width: 70%;
}

.message.user {
  background-color: #e3f2fd;
  align-self: flex-end;
  margin-left: auto;
  border-bottom-right-radius: 4px;
}

.message.other {
  background-color: #f1f0f0;
  align-self: flex-start;
  border-bottom-left-radius: 4px;
}

/* 系统消息样式 */
.message.system {
  background-color: #f0f8ff;
  align-self: center;
  max-width: 80%;
  border-radius: 12px;
  text-align: center;
  padding: 8px 16px;
  margin: 10px auto;
  font-style: italic;
  color: #666;
  border: 1px solid #e0f0ff;
}

.message.system .content {
  font-size: 12px;
}

.message .sender {
  font-size: 12px;
  color: #666;
  margin-bottom: 5px;
}

.message .content {
  word-wrap: break-word;
}

.message-image {
  max-width: 100%;
  max-height: 200px;
  border-radius: 8px;
  object-fit: cover;
}

/* 撤回消息样式 */
.retracted-message {
  font-style: italic;
  color: #999;
  font-size: 12px;
  margin-top: 5px;
}

/* 右键菜单样式 */
.context-menu {
  position: fixed;
  background-color: white;
  border: 1px solid #ddd;
  border-radius: 4px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
  z-index: 1000;
  min-width: 120px;
}

.menu-item {
  padding: 8px 12px;
  cursor: pointer;
  font-size: 14px;
}

.menu-item:hover {
  background-color: #f0f0f0;
}

.chat-input {
  display: flex;
  padding: 15px;
  background-color: #f9f9f9;
  position: relative;
}

.chat-input input {
  flex: 1;
  padding: 10px;
  border: 1px solid #ddd;
  border-radius: 20px;
  margin-right: 10px;
  font-size: 14px;
}

.chat-input button {
  background-color: #4CAF50;
  color: white;
  border: none;
  border-radius: 20px;
  padding: 0 15px;
  cursor: pointer;
  font-size: 16px;
  transition: background-color 0.3s;
  margin-left: 5px;
}

.chat-input button:hover {
  background-color: #45a049;
}

/* 表情选择器 */
.emoji-picker {
  position: absolute;
  bottom: 70px;
  right: 10px;
  background-color: white;
  border: 1px solid #ddd;
  border-radius: 8px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
  padding: 10px;
  z-index: 1000;
  max-width: 90vw;
  max-height: 300px;
  overflow-y: auto;
  display: block;
}

.emoji-grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 8px;
}

.emoji-item {
  font-size: 20px;
  cursor: pointer;
  text-align: center;
  padding: 5px;
  border-radius: 4px;
  transition: background-color 0.2s;
  min-width: 30px;
  min-height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.emoji-item:hover {
  background-color: #f0f0f0;
}

/* 滚动条样式 */
.emoji-picker::-webkit-scrollbar {
  width: 6px;
}

.emoji-picker::-webkit-scrollbar-track {
  background: #f1f1f1;
  border-radius: 3px;
}

.emoji-picker::-webkit-scrollbar-thumb {
  background: #ccc;
  border-radius: 3px;
}

.emoji-picker::-webkit-scrollbar-thumb:hover {
  background: #999;
}

.chat-input input:focus {
  outline: none;
  border-color: #4CAF50;
}

@media (max-width: 480px) {
  .username-setup {
    width: 100%;
    height: 100vh;
    border-radius: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    padding: 20px;
  }
  
  .chat-container {
    width: 100%;
    height: 100vh;
    border-radius: 0;
  }
  
  .chat-messages {
    height: calc(100vh - 150px);
  }
}
</style>