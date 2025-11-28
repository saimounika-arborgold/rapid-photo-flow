import { Component, OnInit, OnDestroy } from '@angular/core';
import { PhotoService, Photo } from '../../services/photo.service';
import { interval, Subscription, forkJoin, of } from 'rxjs';
import { map, catchError } from 'rxjs/operators';

@Component({
  selector: 'app-photo-gallery',
  templateUrl: './photo-gallery.component.html',
  styleUrls: ['./photo-gallery.component.css']
})
export class PhotoGalleryComponent implements OnInit, OnDestroy {
  photos: Photo[] = [];
  allPhotos: Photo[] = []; // Store all photos for filtering
  loading = true;
  selectedPhoto: Photo | null = null;
  selectedPhotoIndex: number = -1;
  showModal = false;
  imageLoadingStates = new Map<string, boolean>(); // Track loading state for each image
  modalImageLoading = false;
  private cachedGroupedPhotos: { groupName: string; photos: Photo[] }[] | null = null;
  private lastPhotosHash: string = '';
  groupedPhotos: { groupName: string; photos: Photo[] }[] = []; // Computed property for template
  
  // Filter properties
  availableTags: string[] = [];
  availableCategories: string[] = [];
  availableAlbums: string[] = [];
  selectedTags: string[] = [];
  selectedCategory: string = '';
  selectedAlbum: string = '';
  searchQuery: string = '';
  showFilters: boolean = false;
  
  // Sort properties
  private _sortBy: 'date' | 'size' | 'name' = 'date';
  get sortBy(): 'date' | 'size' | 'name' {
    return this._sortBy;
  }
  set sortBy(value: 'date' | 'size' | 'name') {
    if (this._sortBy !== value) {
      this._sortBy = value;
      this.applySorting();
    }
  }
  
  private _sortOrder: 'asc' | 'desc' = 'desc';
  get sortOrder(): 'asc' | 'desc' {
    return this._sortOrder;
  }
  set sortOrder(value: 'asc' | 'desc') {
    if (this._sortOrder !== value) {
      this._sortOrder = value;
      this.applySorting();
    }
  }
  
  // Grouping properties
  private _groupBy: 'none' | 'category' | 'album' = 'category';
  get groupBy(): 'none' | 'category' | 'album' {
    return this._groupBy;
  }
  set groupBy(value: 'none' | 'category' | 'album') {
    if (this._groupBy !== value) {
      this._groupBy = value;
      // Clear cache when grouping changes
      this.clearGroupedCache();
      this.updateGroupedPhotos();
    }
  }
  
  // Zoom and pan properties
  zoomLevel: number = 1;
  panX: number = 0;
  panY: number = 0;
  isDragging: boolean = false;
  dragStartX: number = 0;
  dragStartY: number = 0;
  minZoom: number = 0.5;
  maxZoom: number = 5;
  
  // Tag editing
  editingTags: boolean = false;
  editingMetadata: boolean = false;
  newTagInput: string = '';
  editingPhotoId: string | null = null; // Track which photo is being edited
  editingPhotoTagInput: string = '';
  
  // Lightbox editing states
  editingTagsInLightbox: boolean = false;
  editingCategoryInLightbox: boolean = false;
  editingAlbumInLightbox: boolean = false;
  newTagInLightbox: string = '';
  newCategoryInLightbox: string = '';
  newAlbumInLightbox: string = '';
  lightboxDataPanelOpen: boolean = true; // Track if data panel is open/closed
  
  // Photo selection for album assignment
  selectedPhotoIds: Set<string> = new Set();
  isSelectionMode: boolean = false;
  showCreateAlbumForm: boolean = false;
  newAlbumName: string = '';
  
  private refreshSubscription?: Subscription;
  private keydownListener?: (event: KeyboardEvent) => void;

  constructor(private photoService: PhotoService) { }

  ngOnInit(): void {
    this.loadPhotos();
    this.loadFilterOptions();
    // Refresh gallery every 3 seconds to show newly uploaded photos
    this.refreshSubscription = interval(3000).subscribe(() => {
      this.checkQueueAndRefresh();
    });
  }

  loadFilterOptions(): void {
    this.photoService.getAllTags().subscribe({
      next: (tags) => this.availableTags = tags,
      error: () => this.availableTags = []
    });
    this.photoService.getAllCategories().subscribe({
      next: (categories) => this.availableCategories = categories,
      error: () => this.availableCategories = []
    });
    this.photoService.getAllAlbums().subscribe({
      next: (albums) => this.availableAlbums = albums,
      error: () => this.availableAlbums = []
    });
  }

  ngOnDestroy(): void {
    if (this.refreshSubscription) {
      this.refreshSubscription.unsubscribe();
    }
    this.removeKeyboardListeners();
  }

  checkQueueAndRefresh(): void {
    this.photoService.getQueue().subscribe({
      next: (queueItems) => {
        // Only refresh if there are active items (processing or pending)
        const hasActiveItems = queueItems.some(item => 
          item.status === 'processing' || item.status === 'pending'
        );
        
        // Check for newly completed items that aren't in our current photos list
        const completedItems = queueItems.filter(item => 
          item.status === 'completed' && item.photoId
        );
        const hasNewCompleted = completedItems.some(item => {
          const photoId = item.photoId || '';
          return !this.photos.some(p => (p._id || p.id) === photoId);
        });

        // Only refresh if there are truly new items to prevent unnecessary flickering
        if (hasActiveItems || hasNewCompleted) {
          this.loadPhotos(false); // Don't show loading spinner on auto-refresh
        }
      },
      error: () => {
        // Silently fail - queue check is not critical
      }
    });
  }

  loadPhotos(showLoading: boolean = true): void {
    if (showLoading) {
    this.loading = true;
    }
    
    const filters: any = {};
    if (this.selectedTags.length > 0) {
      filters.tags = this.selectedTags;
    }
    if (this.selectedCategory) {
      filters.category = this.selectedCategory;
    }
    if (this.selectedAlbum) {
      filters.album = this.selectedAlbum;
    }
    const searchTrimmed = this.searchQuery.trim();
    if (searchTrimmed) {
      filters.search = searchTrimmed;
    }

    this.photoService.getPhotos(Object.keys(filters).length > 0 ? filters : undefined).subscribe({
      next: (newPhotos) => {
        // Only update if photos actually changed to prevent flickering
        const photosChanged = this.hasPhotosChanged(this.photos, newPhotos);
        if (photosChanged) {
          // Preserve existing loading states - only initialize for truly new photos
          const existingIds = new Set(this.photos.map(p => p._id || p.id));
          newPhotos.forEach(photo => {
            const id = photo._id || photo.id || '';
            // Only set loading state if this is a new photo
            if (!existingIds.has(id) && !this.imageLoadingStates.has(id)) {
              this.imageLoadingStates.set(id, true);
            }
          });
          this.photos = newPhotos;
          this.allPhotos = newPhotos; // Store all for reference
          // Update grouped photos (which will apply sorting)
          this.updateGroupedPhotos();
          // Also apply sorting to photos array if not grouping
          if (this.groupBy === 'none') {
            this.applySorting();
          }
        }
        this.loading = false;
        // Reload filter options after loading photos
        this.loadFilterOptions();
      },
      error: (error) => {
        console.error('Error loading photos:', error);
        this.loading = false;
      }
    });
  }

  applyFilters(): void {
    this.loadPhotos();
    // Sorting will be applied automatically after photos load
  }

  clearFilters(): void {
    this.selectedTags = [];
    this.selectedCategory = '';
    this.selectedAlbum = '';
    this.searchQuery = '';
    this.editingPhotoId = null; // Close any open editing
    this.loadPhotos();
  }

  hasActiveFilters(): boolean {
    return this.selectedTags.length > 0 || 
           this.selectedCategory !== '' || 
           this.selectedAlbum !== '' || 
           this.searchQuery.trim() !== '';
  }

  toggleFilters(): void {
    this.showFilters = !this.showFilters;
    if (!this.showFilters) {
      // Close filters - stop editing but keep filter values
      this.editingPhotoId = null;
    }
  }

  toggleTag(tag: string): void {
    const index = this.selectedTags.indexOf(tag);
    if (index > -1) {
      this.selectedTags.splice(index, 1);
    } else {
      this.selectedTags.push(tag);
    }
    this.applyFilters();
  }

  isTagSelected(tag: string): boolean {
    return this.selectedTags.includes(tag);
  }

  setCategory(category: string): void {
    this.selectedCategory = this.selectedCategory === category ? '' : category;
    this.applyFilters();
  }

  setAlbum(album: string): void {
    this.selectedAlbum = this.selectedAlbum === album ? '' : album;
    this.applyFilters();
  }

  onSearchChange(): void {
    // Debounce search - apply after user stops typing
    if ((this as any).searchTimeout) {
      clearTimeout((this as any).searchTimeout);
    }
    (this as any).searchTimeout = setTimeout(() => {
      this.applyFilters();
    }, 500);
  }

  startEditingPhoto(photo: Photo, event: Event): void {
    event.stopPropagation();
    this.editingPhotoId = photo._id || photo.id || null;
    this.editingPhotoTagInput = '';
  }

  stopEditingPhoto(): void {
    this.editingPhotoId = null;
    this.editingPhotoTagInput = '';
  }

  isEditingPhoto(photo: Photo): boolean {
    const id = photo._id || photo.id || '';
    return this.editingPhotoId === id;
  }

  addTagToPhotoFromGallery(photo: Photo, tag: string): void {
    if (!tag.trim()) return;
    const currentTags = photo.tags || [];
    if (!currentTags.includes(tag.trim())) {
      const updatedTags = [...currentTags, tag.trim()];
      const id = photo._id || photo.id;
      if (id) {
        this.photoService.updatePhoto(id, { tags: updatedTags }).subscribe({
        next: (updatedPhoto) => {
          this.updatePhotoInArrays(updatedPhoto);
          this.updateGroupedPhotos(); // Update grouped photos when photo is updated
          this.loadFilterOptions();
          this.editingPhotoTagInput = '';
        },
          error: (error) => {
            console.error('Error updating photo tags:', error);
            alert('Failed to add tag');
          }
        });
      }
    }
  }

  removeTagFromPhotoFromGallery(photo: Photo, tag: string, event: Event): void {
    event.stopPropagation();
    const currentTags = photo.tags || [];
    const updatedTags = currentTags.filter(t => t !== tag);
    const id = photo._id || photo.id;
    if (id) {
      this.photoService.updatePhoto(id, { tags: updatedTags }).subscribe({
        next: (updatedPhoto) => {
          this.updatePhotoInArrays(updatedPhoto);
          this.updateGroupedPhotos(); // Update grouped photos when photo is updated
          this.loadFilterOptions();
        },
        error: (error) => {
          console.error('Error updating photo tags:', error);
          alert('Failed to remove tag');
        }
      });
    }
  }

  updatePhotoCategoryFromGallery(photo: Photo, category: string, event: Event): void {
    event.stopPropagation();
    const id = photo._id || photo.id;
    if (id) {
      // Trim the category value
      const trimmedCategory = category ? category.trim() : '';
      this.photoService.updatePhoto(id, { category: trimmedCategory }).subscribe({
        next: (updatedPhoto) => {
          this.updatePhotoInArrays(updatedPhoto);
          this.updateGroupedPhotos(); // Update grouped photos when photo is updated
          this.loadFilterOptions();
          this.stopEditingPhoto();
        },
        error: (error) => {
          console.error('Error updating photo category:', error);
          alert('Failed to update category');
        }
      });
    }
  }

  updatePhotoAlbumFromGallery(photo: Photo, album: string, event: Event): void {
    event.stopPropagation();
    const id = photo._id || photo.id;
    if (id) {
      this.photoService.updatePhoto(id, { album }).subscribe({
        next: (updatedPhoto) => {
          this.updatePhotoInArrays(updatedPhoto);
          this.updateGroupedPhotos(); // Update grouped photos when photo is updated
          this.loadFilterOptions();
          this.stopEditingPhoto();
        },
        error: (error) => {
          console.error('Error updating photo album:', error);
          alert('Failed to update album');
        }
      });
    }
  }

  addTagToPhoto(photo: Photo, tag: string): void {
    if (!tag.trim()) return;
    const currentTags = photo.tags || [];
    if (!currentTags.includes(tag.trim())) {
      const updatedTags = [...currentTags, tag.trim()];
      const id = photo._id || photo.id;
      if (id) {
        this.photoService.updatePhoto(id, { tags: updatedTags }).subscribe({
          next: (updatedPhoto) => {
            this.updatePhotoInArrays(updatedPhoto);
            if (this.selectedPhoto && (this.selectedPhoto._id || this.selectedPhoto.id) === id) {
              this.selectedPhoto = updatedPhoto;
            }
            this.updateGroupedPhotos();
            this.loadFilterOptions();
          },
          error: (error) => {
            console.error('Error updating photo tags:', error);
            alert('Failed to add tag');
          }
        });
      }
    }
    this.newTagInput = '';
  }

  removeTagFromPhoto(photo: Photo, tag: string): void {
    const currentTags = photo.tags || [];
    const updatedTags = currentTags.filter(t => t !== tag);
    const id = photo._id || photo.id;
    if (id) {
      this.photoService.updatePhoto(id, { tags: updatedTags }).subscribe({
        next: (updatedPhoto) => {
          this.updatePhotoInArrays(updatedPhoto);
          if (this.selectedPhoto && (this.selectedPhoto._id || this.selectedPhoto.id) === id) {
            this.selectedPhoto = updatedPhoto;
          }
          this.updateGroupedPhotos();
          this.loadFilterOptions();
        },
        error: (error) => {
          console.error('Error updating photo tags:', error);
          alert('Failed to remove tag');
        }
      });
    }
  }

  updatePhotoCategory(photo: Photo, category: string): void {
    const id = photo._id || photo.id;
    if (id) {
      this.photoService.updatePhoto(id, { category }).subscribe({
        next: (updatedPhoto) => {
          this.updatePhotoInArrays(updatedPhoto);
          if (this.selectedPhoto && (this.selectedPhoto._id || this.selectedPhoto.id) === id) {
            this.selectedPhoto = updatedPhoto;
          }
          this.updateGroupedPhotos();
          this.loadFilterOptions();
        },
        error: (error) => {
          console.error('Error updating photo category:', error);
          alert('Failed to update category');
        }
      });
    }
  }

  updatePhotoAlbum(photo: Photo, album: string): void {
    const id = photo._id || photo.id;
    if (id) {
      this.photoService.updatePhoto(id, { album }).subscribe({
        next: (updatedPhoto) => {
          this.updatePhotoInArrays(updatedPhoto);
          if (this.selectedPhoto && (this.selectedPhoto._id || this.selectedPhoto.id) === id) {
            this.selectedPhoto = updatedPhoto;
          }
          this.updateGroupedPhotos();
          this.loadFilterOptions();
        },
        error: (error) => {
          console.error('Error updating photo album:', error);
          alert('Failed to update album');
        }
      });
    }
  }

  hasPhotosChanged(oldPhotos: Photo[], newPhotos: Photo[]): boolean {
    if (oldPhotos.length !== newPhotos.length) {
      return true;
    }
    
    // Check if any photo IDs are different
    const oldIds = new Set(oldPhotos.map(p => p._id || p.id));
    const newIds = new Set(newPhotos.map(p => p._id || p.id));
    
    if (oldIds.size !== newIds.size) {
      return true;
    }
    
    for (const id of newIds) {
      if (!oldIds.has(id)) {
        return true;
      }
    }
    
    return false;
  }

  trackByPhotoId(index: number, photo: Photo): string {
    return photo._id || photo.id || index.toString();
  }

  onImageLoad(photo: Photo): void {
    const id = photo._id || photo.id || '';
    this.imageLoadingStates.set(id, false);
  }

  onImageError(photo: Photo): void {
    const id = photo._id || photo.id || '';
    this.imageLoadingStates.set(id, false);
  }

  isImageLoading(photo: Photo): boolean {
    const id = photo._id || photo.id || '';
    return this.imageLoadingStates.get(id) ?? true;
  }

  onModalImageLoad(): void {
    this.modalImageLoading = false;
  }

  onModalImageStartLoad(): void {
    this.modalImageLoading = true;
  }

  openModal(photo: Photo): void {
    this.selectedPhoto = photo;
    this.selectedPhotoIndex = this.photos.findIndex(p => (p._id || p.id) === (photo._id || photo.id));
    this.showModal = true;
    this.modalImageLoading = true;
    this.resetZoom();
    this.editingTags = false;
    this.editingMetadata = false;
    this.newTagInput = '';
    this.setupKeyboardListeners();
  }

  closeModal(): void {
    this.showModal = false;
    this.selectedPhoto = null;
    this.selectedPhotoIndex = -1;
    this.resetZoom();
    this.removeKeyboardListeners();
    // Reset editing states
    this.editingTagsInLightbox = false;
    this.editingCategoryInLightbox = false;
    this.editingAlbumInLightbox = false;
    this.newTagInLightbox = '';
    this.newCategoryInLightbox = '';
    this.newAlbumInLightbox = '';
    this.lightboxDataPanelOpen = true; // Reset to open by default
  }

  toggleLightboxDataPanel(): void {
    this.lightboxDataPanelOpen = !this.lightboxDataPanelOpen;
  }

  resetZoom(): void {
    this.zoomLevel = 1;
    this.panX = 0;
    this.panY = 0;
  }

  setupKeyboardListeners(): void {
    this.keydownListener = (event: KeyboardEvent) => {
      if (!this.showModal) return;

      switch(event.key) {
        case 'Escape':
          this.closeModal();
          break;
        case 'ArrowLeft':
          event.preventDefault();
          this.previousPhoto();
          break;
        case 'ArrowRight':
          event.preventDefault();
          this.nextPhoto();
          break;
        case '+':
        case '=':
          event.preventDefault();
          this.zoomIn();
          break;
        case '-':
        case '_':
          event.preventDefault();
          this.zoomOut();
          break;
        case '0':
          event.preventDefault();
          this.resetZoom();
          break;
      }
    };
    document.addEventListener('keydown', this.keydownListener);
  }

  removeKeyboardListeners(): void {
    if (this.keydownListener) {
      document.removeEventListener('keydown', this.keydownListener);
      this.keydownListener = undefined;
    }
  }

  nextPhoto(): void {
    if (this.selectedPhotoIndex < this.photos.length - 1) {
      this.selectedPhotoIndex++;
      this.selectedPhoto = this.photos[this.selectedPhotoIndex];
      this.modalImageLoading = true;
      this.resetZoom();
    }
  }

  previousPhoto(): void {
    if (this.selectedPhotoIndex > 0) {
      this.selectedPhotoIndex--;
      this.selectedPhoto = this.photos[this.selectedPhotoIndex];
      this.modalImageLoading = true;
      this.resetZoom();
    }
  }

  canGoNext(): boolean {
    return this.selectedPhotoIndex < this.photos.length - 1;
  }

  canGoPrevious(): boolean {
    return this.selectedPhotoIndex > 0;
  }

  zoomIn(): void {
    this.zoomFromCenter(0.25);
  }

  zoomOut(): void {
    this.zoomFromCenter(-0.25);
    if (this.zoomLevel === 1) {
      this.resetZoom();
    }
  }

  zoomFromCenter(delta: number): void {
    const newZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoomLevel + delta));
    
    if (newZoom !== this.zoomLevel) {
      // When zooming from center using buttons, reset pan to center
      // The transform-origin: center center will handle the centering
      this.zoomLevel = newZoom;
      
      if (this.zoomLevel === 1) {
        this.resetZoom();
      } else {
        // Keep pan at center (0, 0) when zooming from buttons
        // This ensures zoom happens from center
        this.panX = 0;
        this.panY = 0;
      }
    }
  }

  onWheel(event: WheelEvent): void {
    if (!this.showModal) return;
    event.preventDefault();
    
    const delta = event.deltaY > 0 ? -0.1 : 0.1;
    const newZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoomLevel + delta));
    
    if (newZoom !== this.zoomLevel) {
      // Zoom from center - reset pan to center
      this.zoomLevel = newZoom;
      
      if (this.zoomLevel === 1) {
        this.resetZoom();
      } else {
        // Keep pan at center for centered zoom
        this.panX = 0;
        this.panY = 0;
      }
    }
  }

  startDrag(event: MouseEvent | TouchEvent): void {
    if (this.zoomLevel > 1) {
      this.isDragging = true;
      const clientX = 'touches' in event ? event.touches[0].clientX : event.clientX;
      const clientY = 'touches' in event ? event.touches[0].clientY : event.clientY;
      this.dragStartX = clientX - this.panX;
      this.dragStartY = clientY - this.panY;
    }
  }

  onDrag(event: MouseEvent | TouchEvent): void {
    if (this.isDragging && this.zoomLevel > 1) {
      const clientX = 'touches' in event ? event.touches[0].clientX : event.clientX;
      const clientY = 'touches' in event ? event.touches[0].clientY : event.clientY;
      this.panX = clientX - this.dragStartX;
      this.panY = clientY - this.dragStartY;
    }
  }

  endDrag(): void {
    this.isDragging = false;
  }

  onTouchStart(event: TouchEvent): void {
    if (event.touches.length === 1) {
      this.startDrag(event);
    }
  }

  onTouchMove(event: TouchEvent): void {
    if (event.touches.length === 1 && this.isDragging) {
      this.onDrag(event);
    }
  }

  onTouchEnd(): void {
    this.endDrag();
  }

  getImageTransform(): string {
    // Transform from center, panX and panY are offsets from center
    return `translate(${this.panX}px, ${this.panY}px) scale(${this.zoomLevel})`;
  }

  deletePhoto(photo: Photo, event: Event): void {
    event.stopPropagation();
    if (confirm('Are you sure you want to delete this photo?')) {
      const id = photo._id || photo.id;
      if (id) {
        this.photoService.deletePhoto(id).subscribe({
          next: () => {
            // Remove from both photos and allPhotos arrays
            this.photos = this.photos.filter(p => (p._id || p.id) !== id);
            this.allPhotos = this.allPhotos.filter(p => (p._id || p.id) !== id);
            
            // Clear grouped cache and update grouped photos
            this.clearGroupedCache();
            this.updateGroupedPhotos();
            
            // Close modal if the deleted photo was selected
            if (this.selectedPhoto && (this.selectedPhoto._id || this.selectedPhoto.id) === id) {
              this.closeModal();
            }
            
            // Reload photos to ensure sync with server (without showing loading spinner)
            this.loadPhotos(false);
          },
          error: (error) => {
            console.error('Error deleting photo:', error);
            alert('Failed to delete photo: ' + (error.error?.error || error.message || 'Unknown error'));
          }
        });
      }
    }
  }

  formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  }

  formatDate(dateString: string): string {
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - date.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    // If less than 24 hours, show relative time
    if (diffDays === 1) {
      const diffHours = Math.ceil(diffTime / (1000 * 60 * 60));
      if (diffHours < 1) {
        const diffMinutes = Math.ceil(diffTime / (1000 * 60));
        return diffMinutes <= 1 ? 'Just now' : `${diffMinutes} minutes ago`;
      }
      return diffHours === 1 ? '1 hour ago' : `${diffHours} hours ago`;
    }
    
    // If less than 7 days, show relative
    if (diffDays < 7) {
      return diffDays === 1 ? 'Yesterday' : `${diffDays} days ago`;
    }
    
    // Otherwise show formatted date
    return date.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'short', 
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  formatDateFull(dateString: string): string {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  getZoomPercentage(): number {
    return Math.round(this.zoomLevel * 100);
  }

  // Shared sorting method for photos array
  private sortPhotosArray(photos: Photo[]): Photo[] {
    if (!photos || photos.length === 0) {
      return photos;
    }

    const sorted = [...photos];
    sorted.sort((a, b) => {
      let comparison = 0;

      switch (this.sortBy) {
        case 'date':
          const dateA = new Date(a.uploadedAt || 0).getTime();
          const dateB = new Date(b.uploadedAt || 0).getTime();
          comparison = dateA - dateB;
          break;

        case 'size':
          comparison = (a.size || 0) - (b.size || 0);
          break;

        case 'name':
          const nameA = (a.originalName || '').toLowerCase();
          const nameB = (b.originalName || '').toLowerCase();
          comparison = nameA.localeCompare(nameB);
          break;
      }

      // Apply sort order (ascending or descending)
      return this.sortOrder === 'asc' ? comparison : -comparison;
    });

    return sorted;
  }

  // Sorting methods
  applySorting(): void {
    if (!this.photos || this.photos.length === 0) {
      return;
    }
    
    // Clear cache to force recalculation with new sort settings
    this.clearGroupedCache();
    
    // Always update grouped photos - it handles both grouped and ungrouped cases
    // When grouping is disabled, it will sort and update the photos array
    // When grouping is enabled, it will sort within each group
    this.updateGroupedPhotos();
  }

  onSortChange(): void {
    // The setter will automatically call applySorting()
    // This method is kept for the change event, but sorting is handled by the setter
    // Update selected photo index if modal is open
    if (this.showModal && this.selectedPhoto) {
      this.selectedPhotoIndex = this.photos.findIndex(
        p => (p._id || p.id) === (this.selectedPhoto?._id || this.selectedPhoto?.id)
      );
    }
  }

  toggleSortOrder(): void {
    // The setter will automatically call applySorting()
    this.sortOrder = this.sortOrder === 'asc' ? 'desc' : 'asc';
    // Update selected photo index if modal is open
    if (this.showModal && this.selectedPhoto) {
      this.selectedPhotoIndex = this.photos.findIndex(
        p => (p._id || p.id) === (this.selectedPhoto?._id || this.selectedPhoto?.id)
      );
    }
  }

  getSortLabel(): string {
    const sortLabels: { [key: string]: string } = {
      'date': 'Date',
      'size': 'Size',
      'name': 'Name'
    };
    const orderLabel = this.sortOrder === 'asc' ? '↑' : '↓';
    return `${sortLabels[this.sortBy]} ${orderLabel}`;
  }

  // Auto-tagging helper methods
  isAutoTag(photo: Photo, tag: string): boolean {
    if (!photo.autoTags || photo.autoTags.length === 0) {
      return false;
    }
    // Case-insensitive comparison to handle normalization differences
    const normalizedTag = tag.toLowerCase().trim();
    return photo.autoTags.some(autoTag => 
      autoTag.toLowerCase().trim() === normalizedTag
    );
  }

  // Get icon for tag based on category (works for both user and auto tags)
  getTagIcon(tag: string): string {
    const normalizedTag = tag.toLowerCase().trim();
    
    // Nature & Landscape
    if (['nature', 'landscape', 'outdoor', 'sky', 'clouds', 'mountain', 'forest', 'tree', 'flower'].some(t => normalizedTag.includes(t))) {
      return '🌲';
    }
    // Water & Beach
    if (['beach', 'ocean', 'water', 'sea', 'lake', 'river', 'wave'].some(t => normalizedTag.includes(t))) {
      return '🌊';
    }
    // Sun & Weather
    if (['sunset', 'sunrise', 'sun', 'sunny', 'weather'].some(t => normalizedTag.includes(t))) {
      return '☀️';
    }
    // People & Portrait
    if (['portrait', 'person', 'people', 'face', 'human', 'man', 'woman', 'child', 'baby'].some(t => normalizedTag.includes(t))) {
      return '👤';
    }
    // Animals
    if (['animal', 'pet', 'dog', 'cat', 'wildlife', 'bird', 'fish'].some(t => normalizedTag.includes(t))) {
      return '🐾';
    }
    // Food
    if (['food', 'restaurant', 'meal', 'dish', 'cooking', 'recipe'].some(t => normalizedTag.includes(t))) {
      return '🍽️';
    }
    // Vehicles & Transportation
    if (['vehicle', 'car', 'transportation', 'bus', 'train', 'plane', 'bike'].some(t => normalizedTag.includes(t))) {
      return '🚗';
    }
    // Buildings & Architecture
    if (['building', 'architecture', 'urban', 'city', 'house', 'structure'].some(t => normalizedTag.includes(t))) {
      return '🏢';
    }
    // Sports & Activity
    if (['sports', 'activity', 'exercise', 'fitness', 'game', 'play'].some(t => normalizedTag.includes(t))) {
      return '⚽';
    }
    // Default icon
    return '🏷️';
  }

  // Get icon for auto-generated tag (for backward compatibility)
  getAutoTagIcon(tag: string): string {
    return this.getTagIcon(tag);
  }

  // Get icon for category
  getCategoryIcon(category: string): string {
    if (!category) return '';
    const normalizedCategory = category.toLowerCase().trim();
    
    // Nature & Landscape
    if (['nature', 'landscape', 'outdoor', 'wildlife', 'environment'].some(c => normalizedCategory.includes(c))) {
      return '🌲';
    }
    // People & Portrait
    if (['portrait', 'people', 'person', 'human', 'family', 'wedding'].some(c => normalizedCategory.includes(c))) {
      return '👤';
    }
    // Travel & Places
    if (['travel', 'vacation', 'trip', 'destination', 'place', 'location'].some(c => normalizedCategory.includes(c))) {
      return '✈️';
    }
    // Food & Dining
    if (['food', 'restaurant', 'dining', 'cooking', 'cuisine'].some(c => normalizedCategory.includes(c))) {
      return '🍽️';
    }
    // Events
    if (['event', 'party', 'celebration', 'festival', 'concert'].some(c => normalizedCategory.includes(c))) {
      return '🎉';
    }
    // Sports & Fitness
    if (['sports', 'fitness', 'exercise', 'athletic', 'gym'].some(c => normalizedCategory.includes(c))) {
      return '⚽';
    }
    // Art & Creative
    if (['art', 'creative', 'design', 'photography', 'artistic'].some(c => normalizedCategory.includes(c))) {
      return '🎨';
    }
    // Animals & Pets
    if (['animal', 'pet', 'wildlife', 'dog', 'cat'].some(c => normalizedCategory.includes(c))) {
      return '🐾';
    }
    // Architecture & Buildings
    if (['architecture', 'building', 'urban', 'city', 'structure'].some(c => normalizedCategory.includes(c))) {
      return '🏢';
    }
    // Default icon for categories
    return '📁';
  }

  getUserTags(photo: Photo): string[] {
    const allTags = photo.tags || [];
    const autoTags = photo.autoTags || [];
    // Case-insensitive comparison
    return allTags.filter(tag => {
      const normalizedTag = tag.toLowerCase().trim();
      return !autoTags.some(autoTag => 
        autoTag.toLowerCase().trim() === normalizedTag
      );
    });
  }

  getAllTags(photo: Photo): string[] {
    return photo.tags || [];
  }

  // Helper method to clear grouped photos cache
  private clearGroupedCache(): void {
    this.cachedGroupedPhotos = null;
    this.lastPhotosHash = '';
  }

  // Helper method to update a photo in the arrays with new references (triggers change detection)
  private updatePhotoInArrays(updatedPhoto: Photo): void {
    const id = updatedPhoto._id || updatedPhoto.id;
    if (!id) return;

    // Update in photos array with new reference
    const index = this.photos.findIndex(p => (p._id || p.id) === id);
    if (index > -1) {
      this.photos = [...this.photos];
      this.photos[index] = updatedPhoto;
    }

    // Also update allPhotos if it exists
    const allIndex = this.allPhotos.findIndex(p => (p._id || p.id) === id);
    if (allIndex > -1) {
      this.allPhotos = [...this.allPhotos];
      this.allPhotos[allIndex] = updatedPhoto;
    }
  }

  // Update grouped photos (called when data changes, not on every change detection)
  private updateGroupedPhotos(): void {
    // Clear cache to force recalculation when data changes
    this.clearGroupedCache();
    // Create a new array reference to trigger Angular change detection
    const computed = this.computeGroupedPhotos();
    this.groupedPhotos = [...computed];
    
    // When not grouping, also update the photos array with sorted photos
    if (this.groupBy === 'none' && computed.length > 0 && computed[0].photos) {
      this.photos = [...computed[0].photos];
    }
  }

  // Group photos by category or album (with caching to prevent flickering)
  private computeGroupedPhotos(): { groupName: string; photos: Photo[] }[] {
    if (this.groupBy === 'none' || this.photos.length === 0) {
      // When not grouping, return sorted photos
      const sortedPhotos = this.sortPhotosArray([...this.photos]);
      return [{ groupName: 'All Photos', photos: sortedPhotos }];
    }

    // Create a hash of current photos and settings to check if we need to recalculate
    // Include sort settings in hash to ensure recalculation when sort changes
    const photosHash = this.photos.map(p => `${p._id || p.id}:${p.category || ''}:${p.album || ''}`).join(',');
    const currentHash = `${this.photos.length}-${this.groupBy}-${this.sortBy}-${this.sortOrder}-${photosHash}`;
    
    // Return cached result if nothing changed
    if (this.cachedGroupedPhotos && this.lastPhotosHash === currentHash) {
      return this.cachedGroupedPhotos;
    }

    const groups = new Map<string, Photo[]>();
    const ungrouped: Photo[] = [];

    this.photos.forEach(photo => {
      let groupKey = '';
      if (this.groupBy === 'category') {
        groupKey = photo.category && photo.category.trim() !== '' ? photo.category.trim() : '_ungrouped';
      } else if (this.groupBy === 'album') {
        groupKey = photo.album && photo.album.trim() !== '' ? photo.album.trim() : '_ungrouped';
      }

      if (groupKey === '_ungrouped') {
        ungrouped.push(photo);
      } else {
        if (!groups.has(groupKey)) {
          groups.set(groupKey, []);
        }
        groups.get(groupKey)!.push(photo);
      }
    });

    // Sort photos within each group using the shared sorting method
    const sortPhotos = (photos: Photo[]): Photo[] => {
      return this.sortPhotosArray([...photos]);
    };

    // Convert map to array and sort
    const groupedArray: { groupName: string; photos: Photo[] }[] = [];
    groups.forEach((photos, groupName) => {
      groupedArray.push({ groupName, photos: sortPhotos(photos) });
    });

    // Add ungrouped photos if any
    if (ungrouped.length > 0) {
      groupedArray.push({ groupName: 'Others', photos: sortPhotos(ungrouped) });
    }

    // Sort groups alphabetically
    groupedArray.sort((a, b) => {
      if (a.groupName === 'Others') return 1;
      if (b.groupName === 'Others') return -1;
      return a.groupName.localeCompare(b.groupName);
    });

    // Cache the result
    this.cachedGroupedPhotos = groupedArray;
    this.lastPhotosHash = currentHash;

    return groupedArray;
  }

  getGroupIcon(groupName: string): string {
    if (groupName === 'Others' || groupName === 'All Photos') {
      return '📁';
    }
    if (this.groupBy === 'category') {
      return this.getCategoryIcon(groupName);
    }
    return '📂';
  }

  // Photo selection methods
  toggleSelectionMode(): void {
    this.isSelectionMode = !this.isSelectionMode;
    if (!this.isSelectionMode) {
      this.selectedPhotoIds.clear();
    }
  }

  isPhotoSelected(photo: Photo): boolean {
    const id = photo._id || photo.id || '';
    return this.selectedPhotoIds.has(id);
  }

  togglePhotoSelection(photo: Photo): void {
    const id = photo._id || photo.id || '';
    if (!id) return;
    
    if (this.selectedPhotoIds.has(id)) {
      this.selectedPhotoIds.delete(id);
    } else {
      this.selectedPhotoIds.add(id);
    }
  }

  // Album creation and management
  createAlbum(): void {
    if (!this.newAlbumName.trim()) {
      alert('Please enter an album name');
      return;
    }

    const albumName = this.newAlbumName.trim();
    
    // Check if album already exists
    if (this.availableAlbums.some(a => a.toLowerCase() === albumName.toLowerCase())) {
      alert(`Album "${albumName}" already exists!`);
      this.newAlbumName = '';
      return;
    }

    // Create album by assigning the first available photo to it
    if (this.photos.length === 0) {
      alert('No photos available. Upload photos first, then create albums.');
      return;
    }

    // Find first photo without an album, or use the first photo
    let photoToAssign = this.photos.find(p => !p.album || p.album.trim() === '');
    if (!photoToAssign) {
      photoToAssign = this.photos[0];
    }
    
    if (photoToAssign) {
      const id = photoToAssign._id || photoToAssign.id;
      if (id) {
        this.photoService.updatePhoto(id, { album: albumName }).subscribe({
          next: () => {
            this.showCreateAlbumForm = false;
            this.newAlbumName = '';
            // Refresh albums list
            this.loadFilterOptions();
            // Refresh photos to show the new album
            this.loadPhotos(false);
          },
          error: (error) => {
            console.error('Error creating album:', error);
            alert(`Failed to create album: ${error.error?.error || error.message || 'Unknown error'}`);
          }
        });
      }
    }
  }

  assignSelectedPhotosToAlbum(albumName?: string): void {
    const album = albumName || this.selectedAlbum;
    if (this.selectedPhotoIds.size === 0 || !album) {
      return;
    }

    const photoIds = Array.from(this.selectedPhotoIds);
    const updateObservables = photoIds.map(id => {
      return this.photoService.updatePhoto(id, { album: album }).pipe(
        catchError(error => {
          console.error(`Error updating photo ${id}:`, error);
          return of(null); // Continue even if one fails
        })
      );
    });

    forkJoin(updateObservables).subscribe({
      next: (results) => {
        const successCount = results.filter(r => r !== null).length;
        // Clear selection
        this.selectedPhotoIds.clear();
        // Refresh photos and filter options
        this.loadPhotos(false);
        this.loadFilterOptions();
        if (successCount === photoIds.length) {
          alert(`Successfully assigned ${successCount} photo(s) to "${album}"`);
        } else {
          alert(`Assigned ${successCount} of ${photoIds.length} photo(s) to "${album}"`);
        }
      },
      error: (error) => {
        console.error('Error assigning photos to album:', error);
        alert('Failed to assign photos to album. Please try again.');
      }
    });
  }

  // Lightbox editing methods
  startEditingTagsInLightbox(): void {
    this.editingTagsInLightbox = true;
    this.newTagInLightbox = '';
  }

  stopEditingTagsInLightbox(): void {
    this.editingTagsInLightbox = false;
    this.newTagInLightbox = '';
  }

  addTagInLightbox(): void {
    if (!this.selectedPhoto || !this.newTagInLightbox.trim()) return;
    const currentTags = this.selectedPhoto.tags || [];
    if (!currentTags.includes(this.newTagInLightbox.trim())) {
      const updatedTags = [...currentTags, this.newTagInLightbox.trim()];
      const id = this.selectedPhoto._id || this.selectedPhoto.id;
      if (id) {
        this.photoService.updatePhoto(id, { tags: updatedTags }).subscribe({
          next: (updatedPhoto) => {
            this.selectedPhoto = updatedPhoto;
            // Update in photos array too
            const index = this.photos.findIndex(p => (p._id || p.id) === id);
            if (index > -1) {
              this.photos[index] = updatedPhoto;
            }
            this.loadFilterOptions();
            this.newTagInLightbox = '';
          },
          error: (error) => {
            console.error('Error updating photo tags:', error);
            alert('Failed to add tag');
          }
        });
      }
    }
  }

  removeTagInLightbox(tag: string): void {
    if (!this.selectedPhoto) return;
    const currentTags = this.selectedPhoto.tags || [];
    const updatedTags = currentTags.filter(t => t !== tag);
    const id = this.selectedPhoto._id || this.selectedPhoto.id;
    if (id) {
      this.photoService.updatePhoto(id, { tags: updatedTags }).subscribe({
        next: (updatedPhoto) => {
          this.selectedPhoto = updatedPhoto;
          this.updatePhotoInArrays(updatedPhoto);
          this.updateGroupedPhotos(); // Update grouped photos when photo is updated
          this.loadFilterOptions();
        },
        error: (error) => {
          console.error('Error updating photo tags:', error);
          alert('Failed to remove tag');
        }
      });
    }
  }

  startEditingCategoryInLightbox(): void {
    this.editingCategoryInLightbox = true;
    this.newCategoryInLightbox = this.selectedPhoto?.category || '';
  }

  stopEditingCategoryInLightbox(): void {
    this.editingCategoryInLightbox = false;
    this.newCategoryInLightbox = '';
  }

  updateCategoryInLightbox(category?: string): void {
    if (!this.selectedPhoto) return;
    const categoryToSet = category || this.newCategoryInLightbox;
    const id = this.selectedPhoto._id || this.selectedPhoto.id;
    if (id) {
      this.photoService.updatePhoto(id, { category: categoryToSet || '' }).subscribe({
        next: (updatedPhoto) => {
          this.selectedPhoto = updatedPhoto;
          this.updatePhotoInArrays(updatedPhoto);
          this.updateGroupedPhotos(); // Update grouped photos when photo is updated
          this.loadFilterOptions();
          this.stopEditingCategoryInLightbox();
        },
        error: (error) => {
          console.error('Error updating photo category:', error);
          alert('Failed to update category');
        }
      });
    }
  }

  startEditingAlbumInLightbox(): void {
    this.editingAlbumInLightbox = true;
    this.newAlbumInLightbox = this.selectedPhoto?.album || '';
  }

  stopEditingAlbumInLightbox(): void {
    this.editingAlbumInLightbox = false;
    this.newAlbumInLightbox = '';
  }

  updateAlbumInLightbox(album?: string): void {
    if (!this.selectedPhoto) return;
    const albumToSet = album || this.newAlbumInLightbox;
    const id = this.selectedPhoto._id || this.selectedPhoto.id;
    if (id) {
      this.photoService.updatePhoto(id, { album: albumToSet || '' }).subscribe({
        next: (updatedPhoto) => {
          this.selectedPhoto = updatedPhoto;
          this.updatePhotoInArrays(updatedPhoto);
          this.updateGroupedPhotos(); // Update grouped photos when photo is updated
          this.loadFilterOptions();
          this.stopEditingAlbumInLightbox();
        },
        error: (error) => {
          console.error('Error updating photo album:', error);
          alert('Failed to update album');
        }
      });
    }
  }
}

