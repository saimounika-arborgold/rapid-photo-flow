# Setup Instructions

## Quick Start

### 1. Install Backend Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Create a `.env` file in the root directory:

```env
PORT=3000
MONGODB_URI=mongodb://localhost:27017/photo-upload
```

Or use your MongoDB connection string:
```env
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/photo-upload
```

### 3. Install Frontend Dependencies

```bash
cd client
npm install
cd ..
```

### 4. Start the Backend Server

```bash
npm run dev
```

The backend will start on `http://localhost:3000`

### 5. Start the Frontend (in a new terminal)

```bash
cd client
npm start
```

The frontend will start on `http://localhost:4200`

## MongoDB Setup

### Option 1: Local MongoDB

1. Install MongoDB locally
2. Start MongoDB service
3. Use connection string: `mongodb://localhost:27017/photo-upload`

### Option 2: MongoDB Atlas (Cloud)

1. Create a free account at [MongoDB Atlas](https://www.mongodb.com/cloud/atlas)
2. Create a cluster
3. Get your connection string
4. Update `.env` file with your connection string

## Troubleshooting

### Port Already in Use

If port 3000 is already in use, change it in `.env`:
```env
PORT=3001
```

### MongoDB Connection Issues

- Ensure MongoDB is running (if using local)
- Check your connection string format
- Verify network access (if using Atlas)

### Angular Build Issues

Make sure you have Angular CLI installed globally:
```bash
npm install -g @angular/cli@16
```

## Project Structure

```
rapid-photo-upload-project/
├── server/              # Backend Node.js/Express
│   ├── index.js        # Server entry point
│   ├── models/         # MongoDB models
│   ├── routes/         # API routes
│   └── uploads/        # Uploaded photos (created automatically)
├── client/             # Frontend Angular 16
│   └── src/
│       └── app/hen i 
│           ├── components/
│           └── services/
└── package.json        # Backend dependencies

