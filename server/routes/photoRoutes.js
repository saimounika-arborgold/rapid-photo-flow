const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const Photo = require('../models/Photo');
const ProcessingQueue = require('../models/ProcessingQueue');
const imageAnalysisService = require('../services/imageAnalysisService');

const router = express.Router();

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const fileFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png|gif|webp/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype);

  if (mimetype && extname) {
    return cb(null, true);
  } else {
    cb(new Error('Only image files are allowed!'));
  }
};

const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: fileFilter
});

// Multer error handler middleware
const handleMulterError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File too large. Maximum size is 10MB.' });
    }
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }
  if (err) {
    return res.status(400).json({ error: err.message || 'File upload error' });
  }
  next();
};

// Upload single photo
router.post('/upload', upload.single('photo'), handleMulterError, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    // Check MongoDB connection
    if (mongoose.connection.readyState !== 1) {
      console.error('[Upload] MongoDB not connected. ReadyState:', mongoose.connection.readyState);
      return res.status(500).json({ error: 'Database connection error. Please try again.' });
    }

    console.log('[Upload] File received:', {
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      mimetype: req.file.mimetype
    });

    // Create queue item
    const queueItem = new ProcessingQueue({
      filename: req.file.filename,
      originalName: req.file.originalname,
      status: 'processing',
      progress: 50,
      size: req.file.size,
      mimetype: req.file.mimetype
    });
    
    console.log('[Upload] Saving queue item...');
    await queueItem.save();
    console.log('[Upload] Queue item saved:', queueItem._id);

    // Process photo asynchronously
    processPhoto(req.file, queueItem._id).catch(err => {
      console.error('[Upload] Processing error:', err);
      console.error('[Upload] Processing error stack:', err.stack);
    });

    res.status(201).json({
      message: 'Photo queued for processing',
      queueItem: {
        id: queueItem._id,
        filename: queueItem.filename,
        originalName: queueItem.originalName,
        status: queueItem.status,
        progress: queueItem.progress
      }
    });
  } catch (error) {
    console.error('[Upload] Upload error:', error);
    console.error('[Upload] Error message:', error.message);
    console.error('[Upload] Error stack:', error.stack);
    res.status(500).json({ 
      error: 'Failed to upload photo',
      message: error.message || 'Unknown error',
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

// Helper function to process photo
async function processPhoto(file, queueItemId, metadata = {}) {
  try {
    const queueItem = await ProcessingQueue.findById(queueItemId);
    if (!queueItem) return;

    queueItem.status = 'processing';
    queueItem.progress = 50;
    await queueItem.save();

    // Analyze image for auto-tagging
    const imagePath = path.join(__dirname, '../uploads', file.filename);
    let autoTags = [];
    
    try {
      console.log(`[Auto-Tagging] Starting analysis for: ${file.filename}`);
      console.log(`[Auto-Tagging] Image path: ${imagePath}`);
      console.log(`[Auto-Tagging] File exists: ${fs.existsSync(imagePath)}`);
      
      autoTags = await imageAnalysisService.analyzeImage(imagePath);
      
      console.log(`[Auto-Tagging] Generated ${autoTags.length} tags for ${file.filename}:`, autoTags);
      
      if (autoTags.length === 0) {
        console.warn(`[Auto-Tagging] No tags generated for ${file.filename}`);
      }
    } catch (analysisError) {
      console.error('[Auto-Tagging] Error (non-fatal):', analysisError);
      console.error('[Auto-Tagging] Stack:', analysisError.stack);
      // Continue processing even if auto-tagging fails
    }

    queueItem.status = 'processing';
    queueItem.progress = 75;
    await queueItem.save();

    // Merge user-provided tags with auto-generated tags
    const userTags = metadata.tags || [];
    const allTags = [...new Set([...userTags, ...autoTags])]; // Remove duplicates

    const photo = new Photo({
      filename: file.filename,
      originalName: file.originalname,
      path: `/uploads/${file.filename}`,
      size: file.size,
      mimetype: file.mimetype,
      tags: allTags,
      autoTags: autoTags,
      category: metadata.category || '',
      album: metadata.album || ''
    });

    console.log(`[ProcessPhoto] Saving photo to database...`);
    await photo.save();
    console.log(`[ProcessPhoto] Photo saved with ID: ${photo._id}`);

    queueItem.status = 'completed';
    queueItem.progress = 100;
    queueItem.photoId = photo._id;
    queueItem.path = photo.path;
    queueItem.completedAt = new Date();
    await queueItem.save();
    console.log(`[ProcessPhoto] Processing completed successfully`);
  } catch (error) {
    console.error('[ProcessPhoto] Processing error:', error);
    console.error('[ProcessPhoto] Error message:', error.message);
    console.error('[ProcessPhoto] Error stack:', error.stack);
    
    try {
      const queueItem = await ProcessingQueue.findById(queueItemId);
      if (queueItem) {
        queueItem.status = 'failed';
        queueItem.error = error.message || 'Unknown error';
        queueItem.progress = 0;
        await queueItem.save();
        console.log(`[ProcessPhoto] Queue item marked as failed`);
      }
    } catch (saveError) {
      console.error('[ProcessPhoto] Error saving failed status:', saveError);
    }
  }
}

// Upload multiple photos
router.post('/upload-multiple', upload.array('photos', 10), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

    const queueItems = await Promise.all(
      req.files.map(async (file) => {
        const queueItem = new ProcessingQueue({
          filename: file.filename,
          originalName: file.originalname,
          status: 'processing',
          progress: 50,
          size: file.size,
          mimetype: file.mimetype
        });
        await queueItem.save();
        
        // Process photo asynchronously
        processPhoto(file, queueItem._id).catch(err => {
          console.error('Processing error:', err);
        });

        return {
          id: queueItem._id,
          filename: queueItem.filename,
          originalName: queueItem.originalName,
          status: queueItem.status,
          progress: queueItem.progress
        };
      })
    );

    res.status(201).json({
      message: `${queueItems.length} photos queued for processing`,
      queueItems: queueItems
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: 'Failed to upload photos' });
  }
});

// Get all photos with optional filtering
router.get('/', async (req, res) => {
  try {
    const { tags, category, album, search } = req.query;
    let query = {};

    // Filter by tags (comma-separated or array)
    if (tags) {
      const tagArray = Array.isArray(tags) ? tags : tags.split(',').map(t => t.trim());
      query.tags = { $in: tagArray };
    }

    // Filter by category
    if (category) {
      query.category = category;
    }

    // Filter by album
    if (album) {
      query.album = album;
    }

    // Search in originalName and filename
    if (search && search.trim()) {
      const searchRegex = search.trim();
      // If there are other filters, combine with $and
      if (Object.keys(query).length > 0) {
        query = {
          $and: [
            query,
            {
              $or: [
                { originalName: { $regex: searchRegex, $options: 'i' } },
                { filename: { $regex: searchRegex, $options: 'i' } }
              ]
            }
          ]
        };
      } else {
        query.$or = [
          { originalName: { $regex: searchRegex, $options: 'i' } },
          { filename: { $regex: searchRegex, $options: 'i' } }
        ];
      }
    }

    const photos = await Photo.find(query).sort({ uploadedAt: -1 });
    res.json(photos);
  } catch (error) {
    console.error('Error fetching photos:', error);
    res.status(500).json({ error: 'Failed to fetch photos' });
  }
});

// Get all unique tags
router.get('/tags/all', async (req, res) => {
  try {
    const photos = await Photo.find({}, 'tags');
    const allTags = new Set();
    photos.forEach(photo => {
      if (photo.tags && Array.isArray(photo.tags)) {
        photo.tags.forEach(tag => allTags.add(tag));
      }
    });
    res.json(Array.from(allTags).sort());
  } catch (error) {
    console.error('Error fetching tags:', error);
    res.status(500).json({ error: 'Failed to fetch tags' });
  }
});

// Get all unique categories
router.get('/categories/all', async (req, res) => {
  try {
    const categories = await Photo.distinct('category').filter(c => c && c.trim() !== '');
    res.json(categories.sort());
  } catch (error) {
    console.error('Error fetching categories:', error);
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
});

// Get all unique albums
router.get('/albums/all', async (req, res) => {
  try {
    const allAlbums = await Photo.distinct('album');
    const albums = allAlbums.filter(a => a && a.trim() !== '');
    res.json(albums.sort());
  } catch (error) {
    console.error('Error fetching albums:', error);
    res.status(500).json({ error: 'Failed to fetch albums' });
  }
});

// Get albums with photo counts
router.get('/albums/with-counts', async (req, res) => {
  try {
    const allAlbums = await Photo.distinct('album');
    const albums = allAlbums.filter(a => a && a.trim() !== '');
    const albumsWithCounts = await Promise.all(
      albums.map(async (albumName) => {
        const count = await Photo.countDocuments({ album: albumName });
        // Get the first photo in the album for thumbnail
        const firstPhoto = await Photo.findOne({ album: albumName }).sort({ uploadedAt: -1 });
        return {
          name: albumName,
          photoCount: count,
          thumbnail: firstPhoto ? firstPhoto.path : null
        };
      })
    );
    res.json(albumsWithCounts.sort((a, b) => a.name.localeCompare(b.name)));
  } catch (error) {
    console.error('Error fetching albums with counts:', error);
    res.status(500).json({ error: 'Failed to fetch albums with counts' });
  }
});

// Get photos by album name
router.get('/albums/:albumName/photos', async (req, res) => {
  try {
    const { albumName } = req.params;
    const photos = await Photo.find({ album: albumName }).sort({ uploadedAt: -1 });
    res.json(photos);
  } catch (error) {
    console.error('Error fetching photos by album:', error);
    res.status(500).json({ error: 'Failed to fetch photos by album' });
  }
});

// Get processing queue - MUST be before /:id route
router.get('/queue/all', async (req, res) => {
  try {
    const queueItems = await ProcessingQueue.find().sort({ createdAt: -1 }).limit(50);
    res.json(queueItems);
  } catch (error) {
    console.error('Error fetching queue:', error);
    res.status(500).json({ error: 'Failed to fetch queue' });
  }
});

// Get queue item by ID - MUST be before /:id route
router.get('/queue/:id', async (req, res) => {
  try {
    const queueItem = await ProcessingQueue.findById(req.params.id);
    if (!queueItem) {
      return res.status(404).json({ error: 'Queue item not found' });
    }
    res.json(queueItem);
  } catch (error) {
    console.error('Error fetching queue item:', error);
    res.status(500).json({ error: 'Failed to fetch queue item' });
  }
});

// Update photo tags/category/album
router.patch('/:id', async (req, res) => {
  try {
    const { tags, category, album } = req.body;
    const updateData = {};
    
    if (tags !== undefined) {
      updateData.tags = Array.isArray(tags) ? tags : tags.split(',').map(t => t.trim()).filter(t => t);
    }
    if (category !== undefined) {
      updateData.category = category;
    }
    if (album !== undefined) {
      updateData.album = album;
    }

    const photo = await Photo.findByIdAndUpdate(
      req.params.id,
      { $set: updateData },
      { new: true }
    );

    if (!photo) {
      return res.status(404).json({ error: 'Photo not found' });
    }

    res.json(photo);
  } catch (error) {
    console.error('Error updating photo:', error);
    res.status(500).json({ error: 'Failed to update photo' });
  }
});

// Get single photo
router.get('/:id', async (req, res) => {
  try {
    const photo = await Photo.findById(req.params.id);
    if (!photo) {
      return res.status(404).json({ error: 'Photo not found' });
    }
    res.json(photo);
  } catch (error) {
    console.error('Error fetching photo:', error);
    res.status(500).json({ error: 'Failed to fetch photo' });
  }
});

// Delete photo
router.delete('/:id', async (req, res) => {
  try {
    const photo = await Photo.findById(req.params.id);
    if (!photo) {
      return res.status(404).json({ error: 'Photo not found' });
    }

    // Delete file from filesystem
    const filePath = path.join(__dirname, '../uploads', photo.filename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    // Remove from queue if exists
    await ProcessingQueue.findOneAndDelete({ photoId: req.params.id });

    await Photo.findByIdAndDelete(req.params.id);
    res.json({ message: 'Photo deleted successfully' });
  } catch (error) {
    console.error('Error deleting photo:', error);
    res.status(500).json({ error: 'Failed to delete photo' });
  }
});

// Retry failed queue item
router.post('/queue/:id/retry', async (req, res) => {
  try {
    const queueItem = await ProcessingQueue.findById(req.params.id);
    if (!queueItem) {
      return res.status(404).json({ error: 'Queue item not found' });
    }

    if (queueItem.status !== 'failed') {
      return res.status(400).json({ error: 'Can only retry failed items' });
    }

    // Check if file still exists
    const filePath = path.join(__dirname, '../uploads', queueItem.filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found' });
    }

    // Reset queue item
    queueItem.status = 'processing';
    queueItem.progress = 0;
    queueItem.error = null;
    await queueItem.save();

    // Get file info
    const stats = fs.statSync(filePath);
    const file = {
      filename: queueItem.filename,
      originalname: queueItem.originalName,
      size: stats.size,
      mimetype: queueItem.mimetype
    };

    // Process again
    processPhoto(file, queueItem._id).catch(err => {
      console.error('Processing error:', err);
    });

    res.json({ message: 'Queue item queued for retry', queueItem });
  } catch (error) {
    console.error('Error retrying queue item:', error);
    res.status(500).json({ error: 'Failed to retry queue item' });
  }
});

// Delete queue item
router.delete('/queue/:id', async (req, res) => {
  try {
    const queueItem = await ProcessingQueue.findById(req.params.id);
    if (!queueItem) {
      return res.status(404).json({ error: 'Queue item not found' });
    }

    // If not completed, delete the file
    if (queueItem.status !== 'completed' && queueItem.filename) {
      const filePath = path.join(__dirname, '../uploads', queueItem.filename);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    await ProcessingQueue.findByIdAndDelete(req.params.id);
    res.json({ message: 'Queue item deleted successfully' });
  } catch (error) {
    console.error('Error deleting queue item:', error);
    res.status(500).json({ error: 'Failed to delete queue item' });
  }
});

module.exports = router;

