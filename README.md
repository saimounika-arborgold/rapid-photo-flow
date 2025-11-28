# Rapid Photo Upload Project

A full-stack photo upload application built with Angular 16, Node.js 16, Tailwind CSS, and MongoDB.

## Features

- 📸 Upload single or multiple photos
- 🖼️ Photo gallery with grid view
- 🗑️ Delete photos
- 🎨 Modern UI with Tailwind CSS
- 📱 Responsive design
- 🚀 Fast and efficient photo management

## Prerequisites

- Node.js 16.x
- MongoDB (local or connection string)
- Angular CLI 16.x

## Installation

### Backend Setup

1. Install backend dependencies:
```bash
npm install
```

2. Create a `.env` file in the root directory:
```
PORT=3000
MONGODB_URI=your_mongodb_connection_string
```

3. Start the backend server:
```bash
npm run dev
```

The backend will run on `http://localhost:3000`

### Frontend Setup

1. Navigate to the client directory:
```bash
cd client
```

2. Install frontend dependencies:
```bash
npm install
```

3. Start the Angular development server:
```bash
npm start
```

The frontend will run on `http://localhost:4200`

## Project Structure

```
rapid-photo-upload-project/
├── server/
│   ├── index.js              # Express server entry point
│   ├── models/
│   │   └── Photo.js          # MongoDB photo model
│   ├── routes/
│   │   └── photoRoutes.js    # Photo API routes
│   └── uploads/              # Uploaded photos directory
├── client/
│   ├── src/
│   │   ├── app/
│   │   │   ├── components/
│   │   │   │   ├── photo-upload/
│   │   │   │   └── photo-gallery/
│   │   │   └── services/
│   │   │       └── photo.service.ts
│   │   └── styles.css
│   └── angular.json
├── package.json
└── README.md
```

## API Endpoints

- `GET /api/health` - Health check
- `POST /api/photos/upload` - Upload single photo
- `POST /api/photos/upload-multiple` - Upload multiple photos
- `GET /api/photos` - Get all photos
- `GET /api/photos/:id` - Get single photo
- `DELETE /api/photos/:id` - Delete photo

## Technologies Used

- **Frontend**: Angular 16, Tailwind CSS
- **Backend**: Node.js 16, Express.js
- **Database**: MongoDB with Mongoose
- **File Upload**: Multer

## License

ISC

