import { Component, OnInit, OnDestroy } from '@angular/core';
import { PhotoService, AlbumInfo, Photo } from '../../services/photo.service';
import { interval, Subscription, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

@Component({
  selector: 'app-albums',
  templateUrl: './albums.component.html',
  styleUrls: ['./albums.component.css']
})
export class AlbumsComponent implements OnInit, OnDestroy {
  albums: AlbumInfo[] = [];
  loading = true;
  showCreateAlbum = false;
  newAlbumName = '';
  selectedAlbum: string | null = null;
  albumPhotos: Photo[] = [];
  loadingPhotos = false;
  private refreshSubscription?: Subscription;

  constructor(private photoService: PhotoService) { }

  ngOnInit(): void {
    // Load albums first, then auto-create from photos
    this.loadAlbums();
    
    // Auto-create albums after a short delay to ensure albums are loaded
    setTimeout(() => {
      this.autoCreateAlbumsFromPhotos();
    }, 1000);
    
    // Refresh albums list every 5 seconds to catch new albums
    this.refreshSubscription = interval(5000).subscribe(() => {
      if (!this.selectedAlbum && !this.showCreateAlbum) {
        this.loadAlbums();
      }
    });
  }

  autoCreateAlbumsFromPhotos(): void {
    // Get all photos and auto-create albums based on categories
    this.photoService.getPhotos().subscribe({
      next: (photos) => {
        if (photos.length === 0) return;

        const albumMap = new Map<string, Photo[]>();
        const existingAlbums = new Set(this.albums.map(a => a.name.toLowerCase()));
        
        // Group photos by category to create albums
        photos.forEach(photo => {
          if (photo.category && photo.category.trim() !== '') {
            const category = photo.category.trim();
            const categoryLower = category.toLowerCase();
            
            // Only create album if it doesn't already exist
            if (!existingAlbums.has(categoryLower)) {
              if (!albumMap.has(category)) {
                albumMap.set(category, []);
              }
              // Only include photos that don't already have an album assigned
              if (!photo.album || photo.album.trim() === '') {
                albumMap.get(category)!.push(photo);
              }
            }
          }
        });

        // Assign photos to albums based on their category
        const updatePromises: Promise<any>[] = [];
        albumMap.forEach((photosInCategory, categoryName) => {
          if (photosInCategory.length > 0) {
            // Assign all photos in this category to the album
            photosInCategory.forEach(photo => {
              const id = photo._id || photo.id;
              if (id) {
                const updatePromise = this.photoService.updatePhoto(id, { album: categoryName })
                  .pipe(catchError(error => {
                    console.error(`Error assigning photo to album ${categoryName}:`, error);
                    return of(null);
                  }))
                  .toPromise();
                updatePromises.push(updatePromise);
              }
            });
          }
        });

        // Wait for all updates to complete, then refresh
        if (updatePromises.length > 0) {
          Promise.all(updatePromises).then(() => {
            setTimeout(() => {
              this.loadAlbums();
            }, 500);
          });
        }
      },
      error: (error) => {
        console.error('Error auto-creating albums:', error);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.refreshSubscription) {
      this.refreshSubscription.unsubscribe();
    }
  }

  loadAlbums(): void {
    this.loading = true;
    this.photoService.getAlbumsWithCounts().subscribe({
      next: (albums) => {
        this.albums = albums;
        this.loading = false;
      },
      error: (error) => {
        console.error('Error loading albums:', error);
        this.loading = false;
      }
    });
  }

  openAlbum(albumName: string): void {
    this.selectedAlbum = albumName;
    this.loadAlbumPhotos(albumName);
    // Refresh album photos periodically
    if (this.refreshSubscription) {
      this.refreshSubscription.unsubscribe();
    }
    this.refreshSubscription = interval(3000).subscribe(() => {
      if (this.selectedAlbum) {
        this.loadAlbumPhotos(this.selectedAlbum);
      }
    });
  }

  loadAlbumPhotos(albumName: string): void {
    this.loadingPhotos = true;
    this.photoService.getPhotosByAlbum(albumName).subscribe({
      next: (photos) => {
        this.albumPhotos = photos;
        this.loadingPhotos = false;
      },
      error: (error) => {
        console.error('Error loading album photos:', error);
        this.loadingPhotos = false;
      }
    });
  }

  closeAlbumView(): void {
    this.selectedAlbum = null;
    this.albumPhotos = [];
    // Restart general refresh
    if (this.refreshSubscription) {
      this.refreshSubscription.unsubscribe();
    }
    this.refreshSubscription = interval(5000).subscribe(() => {
      if (!this.selectedAlbum && !this.showCreateAlbum) {
        this.loadAlbums();
      }
    });
  }

  toggleCreateAlbum(): void {
    this.showCreateAlbum = !this.showCreateAlbum;
    if (!this.showCreateAlbum) {
      this.newAlbumName = '';
    }
  }

  createAlbum(): void {
    if (!this.newAlbumName.trim()) {
      alert('Please enter an album name');
      return;
    }

    const albumName = this.newAlbumName.trim();
    
    // Check if album already exists
    if (this.albums.some(a => a.name.toLowerCase() === albumName.toLowerCase())) {
      alert(`Album "${albumName}" already exists!`);
      this.newAlbumName = '';
      return;
    }

    console.log(`[Create Album] Creating album: ${albumName}`);

    // Create album by assigning a photo to it (albums are created when photos are assigned)
    this.photoService.getPhotos().subscribe({
      next: (photos) => {
        console.log(`[Create Album] Found ${photos.length} photos`);
        
        if (photos.length === 0) {
          alert('No photos available. Upload photos first, then create albums.');
          return;
        }

        // Find first photo without an album, or use the first photo
        let photoToAssign = photos.find(p => !p.album || p.album.trim() === '');
        if (!photoToAssign) {
          // If all photos have albums, use the first photo anyway (user can reassign later)
          photoToAssign = photos[0];
          console.log(`[Create Album] All photos have albums, using first photo: ${photoToAssign.originalName}`);
        } else {
          console.log(`[Create Album] Found photo without album: ${photoToAssign.originalName}`);
        }
        
        if (photoToAssign) {
          const id = photoToAssign._id || photoToAssign.id;
          console.log(`[Create Album] Photo ID: ${id}`);
          
          if (id) {
            console.log(`[Create Album] Updating photo ${id} with album: ${albumName}`);
            this.photoService.updatePhoto(id, { album: albumName }).subscribe({
              next: (updatedPhoto) => {
                console.log(`[Create Album] Success! Album created: ${albumName}`);
                this.showCreateAlbum = false;
                this.newAlbumName = '';
                // Refresh albums list
                setTimeout(() => {
                  this.loadAlbums();
                }, 500);
              },
              error: (error) => {
                console.error('[Create Album] Error updating photo:', error);
                console.error('[Create Album] Error details:', JSON.stringify(error, null, 2));
                alert(`Failed to create album: ${error.error?.error || error.message || 'Unknown error'}`);
              }
            });
          } else {
            console.error('[Create Album] Photo ID is missing');
            alert('Error: Photo ID not found. Please try again.');
          }
        } else {
          console.error('[Create Album] No photo to assign');
          alert('No photos available to assign to album');
        }
      },
      error: (error) => {
        console.error('[Create Album] Error fetching photos:', error);
        alert(`Failed to fetch photos: ${error.error?.error || error.message || 'Unknown error'}`);
      }
    });
  }

  deleteAlbum(albumName: string, event: Event): void {
    event.stopPropagation();
    if (confirm(`Are you sure you want to delete the album "${albumName}"? This will remove the album from all photos but won't delete the photos themselves.`)) {
      // Remove album from all photos
      this.photoService.getPhotosByAlbum(albumName).subscribe({
        next: (photos) => {
          const updatePromises = photos.map(photo => {
            const id = photo._id || photo.id;
            if (id) {
              return this.photoService.updatePhoto(id, { album: '' }).toPromise();
            }
            return Promise.resolve();
          });

          Promise.all(updatePromises).then(() => {
            this.loadAlbums();
            if (this.selectedAlbum === albumName) {
              this.closeAlbumView();
            }
          });
        },
        error: (error) => {
          console.error('Error deleting album:', error);
          alert('Failed to delete album');
        }
      });
    }
  }

  formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  }
}

