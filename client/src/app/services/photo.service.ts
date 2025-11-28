import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface Photo {
  _id?: string;
  id?: string;
  filename: string;
  originalName: string;
  path: string;
  size: number;
  mimetype: string;
  tags?: string[];
  autoTags?: string[];
  category?: string;
  album?: string;
  uploadedAt: string;
}

export interface QueueItem {
  _id?: string;
  id?: string;
  filename: string;
  originalName: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  progress: number;
  error?: string;
  photoId?: string;
  path?: string;
  size?: number;
  mimetype?: string;
  createdAt: string;
  completedAt?: string;
}

export interface AlbumInfo {
  name: string;
  photoCount: number;
  thumbnail: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class PhotoService {
  private apiUrl = 'http://localhost:3000/api/photos';

  constructor(private http: HttpClient) { }

  uploadPhoto(file: File): Observable<any> {
    const formData = new FormData();
    formData.append('photo', file);
    return this.http.post(`${this.apiUrl}/upload`, formData);
  }

  uploadMultiplePhotos(files: File[]): Observable<any> {
    const formData = new FormData();
    files.forEach(file => {
      formData.append('photos', file);
    });
    return this.http.post(`${this.apiUrl}/upload-multiple`, formData);
  }

  getPhotos(filters?: { tags?: string[]; category?: string; album?: string; search?: string }): Observable<Photo[]> {
    let httpParams = new HttpParams();
    if (filters) {
      if (filters.tags && filters.tags.length > 0) {
        httpParams = httpParams.set('tags', filters.tags.join(','));
      }
      if (filters.category) {
        httpParams = httpParams.set('category', filters.category);
      }
      if (filters.album) {
        httpParams = httpParams.set('album', filters.album);
      }
      if (filters.search && filters.search.trim()) {
        httpParams = httpParams.set('search', filters.search.trim());
      }
    }
    return this.http.get<Photo[]>(this.apiUrl, { params: httpParams });
  }

  getAllTags(): Observable<string[]> {
    return this.http.get<string[]>(`${this.apiUrl}/tags/all`);
  }

  getAllCategories(): Observable<string[]> {
    return this.http.get<string[]>(`${this.apiUrl}/categories/all`);
  }

  getAllAlbums(): Observable<string[]> {
    return this.http.get<string[]>(`${this.apiUrl}/albums/all`);
  }

  getAlbumsWithCounts(): Observable<AlbumInfo[]> {
    return this.http.get<AlbumInfo[]>(`${this.apiUrl}/albums/with-counts`);
  }

  getPhotosByAlbum(albumName: string): Observable<Photo[]> {
    return this.http.get<Photo[]>(`${this.apiUrl}/albums/${encodeURIComponent(albumName)}/photos`);
  }

  updatePhoto(id: string, data: { tags?: string[]; category?: string; album?: string }): Observable<Photo> {
    return this.http.patch<Photo>(`${this.apiUrl}/${id}`, data);
  }

  getPhoto(id: string): Observable<Photo> {
    return this.http.get<Photo>(`${this.apiUrl}/${id}`);
  }

  deletePhoto(id: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}/${id}`);
  }

  // Queue methods
  getQueue(): Observable<QueueItem[]> {
    return this.http.get<QueueItem[]>(`${this.apiUrl}/queue/all`);
  }

  getQueueItem(id: string): Observable<QueueItem> {
    return this.http.get<QueueItem>(`${this.apiUrl}/queue/${id}`);
  }

  retryQueueItem(id: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/queue/${id}/retry`, {});
  }

  deleteQueueItem(id: string): Observable<any> {
    return this.http.delete(`${this.apiUrl}/queue/${id}`);
  }
}

