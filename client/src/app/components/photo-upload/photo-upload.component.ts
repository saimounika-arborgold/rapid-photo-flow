import { Component, OnDestroy } from '@angular/core';
import { PhotoService } from '../../services/photo.service';

@Component({
  selector: 'app-photo-upload',
  templateUrl: './photo-upload.component.html',
  styleUrls: ['./photo-upload.component.css']
})
export class PhotoUploadComponent implements OnDestroy {
  selectedFiles: File[] = [];
  filesToUpload: File[] = [];
  isUploading = false;
  uploadProgress = 0;
  uploadMessage = '';
  showReview = false;
  previewUrls: { file: File; url: string; loading?: boolean }[] = [];

  constructor(private photoService: PhotoService) { }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.selectedFiles = Array.from(input.files);
      this.filesToUpload = [...this.selectedFiles];
      this.uploadMessage = '';
      this.showReview = true;
      this.generatePreviews();
    }
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    
    if (event.dataTransfer?.files) {
      this.selectedFiles = Array.from(event.dataTransfer.files);
      this.filesToUpload = [...this.selectedFiles];
      this.uploadMessage = '';
      this.showReview = true;
      this.generatePreviews();
    }
  }

  generatePreviews(): void {
    // Clear previous previews
    this.previewUrls.forEach(preview => URL.revokeObjectURL(preview.url));
    this.previewUrls = [];

    // Generate new previews
    this.filesToUpload.forEach(file => {
      const url = URL.createObjectURL(file);
      this.previewUrls.push({ file, url, loading: true });
    });
  }

  onPreviewImageLoad(index: number): void {
    if (this.previewUrls[index]) {
      this.previewUrls[index].loading = false;
    }
  }

  isPreviewLoading(index: number): boolean {
    return this.previewUrls[index]?.loading ?? true;
  }

  removeFromReview(index: number): void {
    const removed = this.previewUrls[index];
    URL.revokeObjectURL(removed.url);
    this.previewUrls.splice(index, 1);
    this.filesToUpload.splice(index, 1);
    this.selectedFiles = [...this.filesToUpload];
    
    if (this.filesToUpload.length === 0) {
      this.showReview = false;
    }
  }

  backToSelection(): void {
    this.previewUrls.forEach(preview => URL.revokeObjectURL(preview.url));
    this.previewUrls = [];
    this.selectedFiles = [];
    this.filesToUpload = [];
    this.showReview = false;
    this.uploadMessage = '';
  }

  uploadPhotos(): void {
    if (this.filesToUpload.length === 0) {
      this.uploadMessage = 'Please select at least one photo';
      return;
    }

    this.isUploading = true;
    this.uploadProgress = 0;
    this.uploadMessage = '';

    if (this.filesToUpload.length === 1) {
      this.photoService.uploadPhoto(this.filesToUpload[0]).subscribe({
        next: (response) => {
          this.uploadMessage = 'Photo queued for processing!';
          this.previewUrls.forEach(preview => URL.revokeObjectURL(preview.url));
          this.previewUrls = [];
          this.selectedFiles = [];
          this.filesToUpload = [];
          this.showReview = false;
          this.isUploading = false;
          this.uploadProgress = 100;
          // Auto-hide success message after 10 seconds
          setTimeout(() => {
            this.uploadMessage = '';
          }, 10000);
        },
        error: (error) => {
          this.uploadMessage = 'Error uploading photo: ' + (error.error?.error || error.message);
          this.isUploading = false;
          // Auto-dismiss error message after 10 seconds
          setTimeout(() => {
            this.uploadMessage = '';
          }, 10000);
        }
      });
    } else {
      this.photoService.uploadMultiplePhotos(this.filesToUpload).subscribe({
        next: (response) => {
          this.uploadMessage = `${response.queueItems?.length || this.filesToUpload.length} photos queued for processing!`;
          this.previewUrls.forEach(preview => URL.revokeObjectURL(preview.url));
          this.previewUrls = [];
          this.selectedFiles = [];
          this.filesToUpload = [];
          this.showReview = false;
          this.isUploading = false;
          this.uploadProgress = 100;
          // Auto-hide success message after 10 seconds
          setTimeout(() => {
            this.uploadMessage = '';
          }, 10000);
        },
        error: (error) => {
          this.uploadMessage = 'Error uploading photos: ' + (error.error?.error || error.message);
          this.isUploading = false;
          // Auto-dismiss error message after 10 seconds
          setTimeout(() => {
            this.uploadMessage = '';
          }, 10000);
        }
      });
    }
  }

  clearSelection(): void {
    this.previewUrls.forEach(preview => URL.revokeObjectURL(preview.url));
    this.previewUrls = [];
    this.selectedFiles = [];
    this.filesToUpload = [];
    this.showReview = false;
    this.uploadMessage = '';
  }

  ngOnDestroy(): void {
    // Clean up object URLs
    this.previewUrls.forEach(preview => URL.revokeObjectURL(preview.url));
  }

  formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  }
}

