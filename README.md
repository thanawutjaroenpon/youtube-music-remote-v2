# YouTube Music Remote V2

โปรเจกต์นี้ทำให้มือถือกลายเป็นรีโมทสำหรับค้นหาและสั่งเปิดเพลง YouTube Music บน Mac

## จุดเด่น
- Frontend เป็น Angular แบบมี `@angular/cli` อยู่ในโปรเจกต์แล้ว
- ไม่ต้องติดตั้ง Angular global
- หน้าเว็บ responsive ใช้งานบนมือถือเป็นหลัก
- ค้นหาเพลงจาก YouTube ได้
- เลือกเพลงแล้วสั่งเปิดบน Mac ได้
- มีปุ่มควบคุมพื้นฐาน: Home / Previous / Pause / Resume / Next

---

## โครงสร้าง
- `frontend/` Angular app
- `backend/` Node.js API สำหรับค้นหาและควบคุม Mac

---

## สิ่งที่ต้องมี
- Node.js 18 หรือใหม่กว่า
- Mac กับมือถืออยู่ Wi‑Fi เดียวกัน
- แนะนำใช้ Google Chrome บน Mac

เช็กเวอร์ชัน
```bash
node -v
npm -v
```

---

## 1) รัน backend บน Mac
เปิด Terminal:
```bash
cd backend
npm install
npm run dev
```

ถ้าจะใช้ browser ตัวอื่น ระบุได้ เช่น Safari
```bash
BROWSER="Safari" npm run dev
```

backend จะรันที่:
```bash
http://localhost:3000
```

---

## 2) รัน frontend โดยไม่ต้องลง Angular global
เปิดอีกหน้าต่าง Terminal:
```bash
cd frontend
npm install
npm start
```

คำสั่ง `npm start` จะใช้ `ng` จากในโปรเจกต์เอง ไม่ต้อง `npm install -g @angular/cli`

frontend จะรันที่:
```bash
http://localhost:4200
```

---

## 3) หา IP ของ Mac
บน Mac ใช้คำสั่งนี้:
```bash
ipconfig getifaddr en0
```
ถ้าไม่ได้ ลอง:
```bash
ipconfig getifaddr en1
```

สมมติได้ IP เป็น `192.168.1.23`

ให้เปิดจากมือถือที่:
```text
http://192.168.1.23:4200
```

จากนั้นในช่อง Backend URL ของหน้าเว็บ ให้ใส่:
```text
http://192.168.1.23:3000
```

---

## 4) ถ้าปุ่ม Pause / Next / Previous ใช้ไม่ได้
macOS มักต้องอนุญาตสิทธิให้ Terminal หรือ Node ก่อน

ไปที่:
- System Settings
- Privacy & Security
- Accessibility

แล้วเปิดสิทธิให้แอป Terminal หรือ iTerm ที่คุณใช้รัน backend

บางเครื่องอาจต้องเปิดที่ Automation เพิ่มด้วย

---

## 5) วิธีใช้งาน
1. เปิด backend บน Mac
2. เปิด frontend บน Mac
3. ใช้มือถือเข้าเว็บ frontend ผ่าน IP ของ Mac
4. ใส่ Backend URL
5. ค้นหาเพลง
6. กด `เปิดบน Mac`

---

## หมายเหตุ
- การค้นหาใช้ `yt-search` ดึงผลจาก YouTube แล้วเปิดผ่าน `music.youtube.com/watch?v=...`
- ปุ่มควบคุมใช้ media keys ของ macOS ผ่าน AppleScript
- ถ้า Chrome เป็น browser หลักอยู่แล้วจะทำงานลื่นที่สุด

---

## Deploy ขึ้น subdomain (เช่น music.mk-view.online) + Auth

เมื่อต้องการให้เว็บเข้าถึงจากอินเทอร์เน็ตที่ subdomain และใส่รหัสผ่าน:

### 1. Build frontend
```bash
cd frontend
npm run build
```

### 2. ตั้งค่ารหัสผ่าน (Backend)
ในโฟลเดอร์ `backend` สร้างไฟล์ `.env` (หรือ export ใน shell):
```bash
# ตัวอย่าง — อย่า commit .env
AUTH_PASSWORD=รหัสผ่านที่ต้องการ
```
ดู `backend/.env.example` สำหรับตัวแปรอื่น

### 3. รัน server แบบ serve ทั้ง API + เว็บ
```bash
cd backend
node server.js
```
ถ้ามีโฟลเดอร์ `frontend/dist/youtube-music-remote/browser` อยู่ backend จะ serve หน้าเว็บจากนั้นด้วย (เข้าหน้าแรกจะเห็น login ก่อน)

### 4. ชี้ subdomain ผ่าน Cloudflare
- ใน Cloudflare → เลือกโดเมน (เช่น mk-view.online)
- ไปที่ **DNS** → เพิ่ม record:
  - Type: **A** หรือ **CNAME**
  - Name: **music** (ได้ subdomain เป็น music.mk-view.online)
  - Value: IP ของเครื่องที่รัน server **หรือ** hostname ของ Cloudflare Tunnel (ดูด้านล่าง)

### 5. ถ้าใช้ Cloudflare Tunnel (music → 4200, music-backend → 3000)
ถ้า config tunnel แบบนี้:
- **music.mk-view.online** → `http://localhost:4200`
- **music-backend.mk-view.online** → `http://localhost:3000`

ต้องให้พอร์ต 4200 เสิร์ฟ **production build** (ที่ยิง API ไป music-backend) ไม่ใช่ `ng serve`:

```bash
# Terminal 1 — Backend
cd backend && node server.js

# Terminal 2 — Frontend (production build บน 4200)
cd frontend
npm run public
```

`npm run public` = build production แล้ว serve ที่พอร์ต 4200 (ใช้ได้กับ tunnel ข้างบน)

- **อย่าใช้** `npm start` (ng serve) สำหรับ public เพราะจะยิง API ไป localhost:3000 ซึ่งจากมือถือจะผิด
- **ใช้** `npm run public` เพื่อให้แอปยิงไปที่ `https://music-backend.mk-view.online`

จากนั้นรัน cloudflared ตาม config แล้วเข้า `https://music.mk-view.online` จะเห็น login และยิง backend ถูกโดเมน

---

## คำสั่งรวบรัด
### backend
```bash
cd backend
npm install
npm run dev
```

### frontend
```bash
cd frontend
npm install
npm start
```
