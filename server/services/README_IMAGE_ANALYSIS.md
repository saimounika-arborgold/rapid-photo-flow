# Image Analysis Service - Auto Tagging

This service automatically analyzes uploaded images and generates tags based on their content using machine learning models.

## Current Implementation

The service currently uses a **mock implementation** that demonstrates the structure. To use a real ML API, follow the setup instructions below.

## Supported ML Providers

### 1. Clarifai (Recommended for Free Tier)

**Setup:**
1. Sign up at https://www.clarifai.com/
2. Get your API key from the dashboard
3. Install the package: `npm install clarifai`
4. Set environment variables:
   ```bash
   IMAGE_ANALYSIS_PROVIDER=clarifai
   IMAGE_ANALYSIS_API_KEY=your_clarifai_api_key
   ```

**Uncomment and configure** the `analyzeWithClarifai()` method in `imageAnalysisService.js`.

### 2. Google Cloud Vision API

**Setup:**
1. Create a Google Cloud project
2. Enable Vision API
3. Create service account and download credentials
4. Install the package: `npm install @google-cloud/vision`
5. Set environment variables:
   ```bash
   IMAGE_ANALYSIS_PROVIDER=google
   GOOGLE_APPLICATION_CREDENTIALS=path/to/credentials.json
   ```

**Uncomment and configure** the `analyzeWithGoogleVision()` method in `imageAnalysisService.js`.

### 3. AWS Rekognition

**Setup:**
1. Create AWS account
2. Set up IAM user with Rekognition permissions
3. Install the package: `npm install aws-sdk`
4. Set environment variables:
   ```bash
   IMAGE_ANALYSIS_PROVIDER=aws
   AWS_ACCESS_KEY_ID=your_access_key
   AWS_SECRET_ACCESS_KEY=your_secret_key
   AWS_REGION=us-east-1
   ```

**Uncomment and configure** the `analyzeWithAWSRekognition()` method in `imageAnalysisService.js`.

## Configuration

Add to your `.env` file:

```env
# Image Analysis Configuration
IMAGE_ANALYSIS_PROVIDER=mock  # Options: mock, clarifai, google, aws
IMAGE_ANALYSIS_API_KEY=your_api_key_here
```

## How It Works

1. When a photo is uploaded, it's added to the processing queue
2. During processing, the `imageAnalysisService.analyzeImage()` method is called
3. The service analyzes the image and returns an array of tags
4. Auto-generated tags are stored in the `autoTags` field
5. User-provided tags and auto-generated tags are merged in the `tags` field
6. Tags are displayed in the UI with visual distinction (🤖 icon for auto-generated)

## Customization

### Adjusting Confidence Thresholds

In the provider methods, you can adjust the confidence threshold:

```javascript
.filter(concept => concept.value > 0.7) // Only tags with >70% confidence
```

### Adding Custom Tag Processing

You can add custom logic to process or filter tags before they're saved:

```javascript
// In processPhoto function
autoTags = await imageAnalysisService.analyzeImage(imagePath);
// Custom processing
autoTags = autoTags.map(tag => tag.toLowerCase().replace(/\s+/g, '-'));
```

## Testing

The mock service will generate random tags for demonstration. To test with a real ML service:

1. Set up your chosen provider
2. Update environment variables
3. Upload a test image
4. Check the console logs for generated tags
5. Verify tags appear in the UI

## Notes

- Auto-tagging is non-blocking - if it fails, photo processing continues
- Auto-generated tags are merged with user-provided tags
- Duplicate tags are automatically removed
- Tags are normalized (lowercase, trimmed)

