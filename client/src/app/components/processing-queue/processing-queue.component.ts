import { Component, OnInit, OnDestroy } from '@angular/core';
import { PhotoService, QueueItem } from '../../services/photo.service';
import { interval, Subscription, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

@Component({
  selector: 'app-processing-queue',
  templateUrl: './processing-queue.component.html',
  styleUrls: ['./processing-queue.component.css']
})
export class ProcessingQueueComponent implements OnInit, OnDestroy {
  queueItems: QueueItem[] = [];
  loading = true;
  error: string | null = null;
  private refreshSubscription?: Subscription;

  constructor(private photoService: PhotoService) { }

  ngOnInit(): void {
    this.loadQueue();
    // Refresh queue every 2 seconds
    this.refreshSubscription = interval(2000).subscribe(() => {
      this.loadQueue();
    });
  }

  ngOnDestroy(): void {
    if (this.refreshSubscription) {
      this.refreshSubscription.unsubscribe();
    }
  }

  loadQueue(): void {
    this.photoService.getQueue().subscribe({
      next: (items) => {
        this.queueItems = items;
        this.loading = false;
        this.error = null;
      },
      error: (error) => {
        console.error('Error loading queue:', error);
        this.loading = false;
        this.error = error.error?.error || error.message || 'Failed to load queue';
        // Don't show error if it's just a network issue that might resolve
        if (error.status === 0) {
          this.error = 'Cannot connect to server. Make sure the backend is running.';
        }
      }
    });
  }

  retryItem(item: QueueItem): void {
    const id = item._id || item.id;
    if (id) {
      this.photoService.retryQueueItem(id).subscribe({
        next: () => {
          this.loadQueue();
        },
        error: (error) => {
          console.error('Error retrying item:', error);
          alert('Failed to retry item');
        }
      });
    }
  }

  deleteItem(item: QueueItem): void {
    if (confirm('Are you sure you want to remove this item from the queue?')) {
      const id = item._id || item.id;
      if (id) {
        this.photoService.deleteQueueItem(id).subscribe({
          next: () => {
            this.queueItems = this.queueItems.filter(q => (q._id || q.id) !== id);
          },
          error: (error) => {
            console.error('Error deleting item:', error);
            alert('Failed to delete item');
          }
        });
      }
    }
  }

  getStatusColor(status: string): string {
    switch (status) {
      case 'completed':
        return 'bg-green-100 text-green-800';
      case 'processing':
        return 'bg-blue-100 text-blue-800';
      case 'failed':
        return 'bg-red-100 text-red-800';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  }

  getStatusIcon(status: string): string {
    switch (status) {
      case 'completed':
        return '✓';
      case 'processing':
        return '⟳';
      case 'failed':
        return '✗';
      case 'pending':
        return '⏳';
      default:
        return '?';
    }
  }

  hasActiveItems(): boolean {
    return this.queueItems.some(item => 
      item.status === 'pending' || item.status === 'processing'
    );
  }

  allItemsCompleted(): boolean {
    return this.queueItems.length > 0 && 
           this.queueItems.every(item => item.status === 'completed');
  }

  clearCompletedItems(): void {
    if (confirm('Are you sure you want to clear all completed items from the queue?')) {
      const completedItems = this.queueItems.filter(item => item.status === 'completed');
      if (completedItems.length === 0) {
        return;
      }

      // Delete all completed items using forkJoin
      const deleteObservables = completedItems.map(item => {
        const id = item._id || item.id;
        if (id) {
          return this.photoService.deleteQueueItem(id).pipe(
            catchError(error => {
              console.error('Error deleting item:', id, error);
              return of(null); // Continue even if one fails
            })
          );
        }
        return of(null);
      });

      forkJoin(deleteObservables).subscribe({
        next: () => {
          // Remove completed items from local array
          this.queueItems = this.queueItems.filter(item => item.status !== 'completed');
        },
        error: (error) => {
          console.error('Error clearing completed items:', error);
          alert('Failed to clear some items. Please try again.');
          // Reload queue to sync with server
          this.loadQueue();
        }
      });
    }
  }

  formatFileSize(bytes: number): string {
    if (!bytes || bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  }

  formatDate(dateString: string): string {
    const date = new Date(dateString);
    return date.toLocaleDateString() + ' ' + date.toLocaleTimeString();
  }
}

