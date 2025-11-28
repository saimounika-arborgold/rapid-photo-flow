import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { HttpClientModule } from '@angular/common/http';
import { FormsModule } from '@angular/forms';

import { AppComponent } from './app.component';
import { PhotoUploadComponent } from './components/photo-upload/photo-upload.component';
import { PhotoGalleryComponent } from './components/photo-gallery/photo-gallery.component';
import { ProcessingQueueComponent } from './components/processing-queue/processing-queue.component';
import { PhotoService } from './services/photo.service';

@NgModule({
  declarations: [
    AppComponent,
    PhotoUploadComponent,
    PhotoGalleryComponent,
    ProcessingQueueComponent
  ],
  imports: [
    BrowserModule,
    HttpClientModule,
    FormsModule
  ],
  providers: [PhotoService],
  bootstrap: [AppComponent]
})
export class AppModule { }

