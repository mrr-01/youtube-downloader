from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import yt_dlp
import os
import uuid
import tempfile
from typing import Optional, List

app = FastAPI(title="YouTube Downloader API", version="1.0.0")

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Models
class VideoInfo(BaseModel):
    title: str
    duration: int
    thumbnail: str
    formats: List[dict]

class DownloadRequest(BaseModel):
    url: str
    format_type: str = "video"
    quality: str = "best"
    audio_format: str = "mp3"

# Helper function to get video info
def get_video_info(url: str):
    ydl_opts = {
        'quiet': True,
        'no_warnings': True,
    }
    
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
            formats = []
            
            for f in info.get('formats', []):
                if f.get('vcodec') != 'none' and f.get('height'):
                    formats.append({
                        'quality': f"{f.get('height', 'unknown')}p",
                        'format_id': f['format_id'],
                        'ext': f['ext'],
                        'filesize': f.get('filesize', 0)
                    })
            
            return {
                'title': info.get('title', 'Unknown'),
                'duration': info.get('duration', 0),
                'thumbnail': info.get('thumbnail', ''),
                'formats': formats[:10]
            }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

# Serve HTML, CSS, and JS files
@app.get("/")
async def root():
    return FileResponse("index.html")

@app.get("/style.css")
async def serve_css():
    return FileResponse("style.css")

@app.get("/main.js")
async def serve_js():
    return FileResponse("main.js")

# API Endpoints
@app.get("/info")
async def info(url: str = Query(..., description="YouTube URL")):
    return get_video_info(url)

@app.post("/download/info")
async def download_info(request: DownloadRequest):
    return get_video_info(request.url)

@app.get("/download")
async def download_video(
    url: str = Query(..., description="YouTube URL"),
    format_type: str = Query("video", description="video or audio"),
    quality: str = Query("best", description="best, 1080p, 720p, 480p, 360p"),
    audio_format: str = Query("mp3", description="mp3, m4a, webm")
):
    unique_id = str(uuid.uuid4())[:8]
    temp_dir = tempfile.gettempdir()
    
    quality_map = {
        "best": 'bestvideo+bestaudio/best',
        "1080p": 'bestvideo[height<=1080]+bestaudio/best[height<=1080]',
        "720p": 'bestvideo[height<=720]+bestaudio/best[height<=720]',
        "480p": 'bestvideo[height<=480]+bestaudio/best[height<=480]',
        "360p": 'bestvideo[height<=360]+bestaudio/best[height<=360]',
    }
    
    if format_type == "audio":
        ydl_opts = {
            'format': 'bestaudio/best',
            'postprocessors': [{
                'key': 'FFmpegExtractAudio',
                'preferredcodec': audio_format,
                'preferredquality': '192',
            }],
            'outtmpl': os.path.join(temp_dir, f'%(title)s_{unique_id}.%(ext)s'),
            'quiet': True,
            'no_warnings': True,
        }
    else:
        format_str = quality_map.get(quality, 'bestvideo+bestaudio/best')
        ydl_opts = {
            'format': format_str,
            'merge_output_format': 'mp4',
            'outtmpl': os.path.join(temp_dir, f'%(title)s_{unique_id}.%(ext)s'),
            'quiet': True,
            'no_warnings': True,
        }
    
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            title = info.get('title', 'video')
            title = "".join(c for c in title if c.isalnum() or c in (' ', '-', '_')).rstrip()
            
            downloaded_file = None
            for file in os.listdir(temp_dir):
                if unique_id in file and (file.endswith('.mp4') or file.endswith('.mp3') or file.endswith(f'.{audio_format}') or file.endswith('.webm') or file.endswith('.m4a')):
                    downloaded_file = os.path.join(temp_dir, file)
                    break
            
            if downloaded_file and os.path.exists(downloaded_file):
                if format_type == 'video':
                    mime_type = 'video/mp4'
                    filename = f"{title}.mp4"
                else:
                    mime_type = f'audio/{audio_format}'
                    filename = f"{title}.{audio_format}"
                
                return FileResponse(
                    path=downloaded_file,
                    filename=filename,
                    media_type=mime_type
                )
            else:
                raise HTTPException(status_code=500, detail="File not found after download")
                
    except Exception as e:
        try:
            for file in os.listdir(temp_dir):
                if unique_id in file:
                    os.remove(os.path.join(temp_dir, file))
        except:
            pass
        raise HTTPException(status_code=400, detail=str(e))

@app.on_event("shutdown")
async def cleanup():
    temp_dir = tempfile.gettempdir()
    for file in os.listdir(temp_dir):
        if file.endswith(('.mp4', '.mp3', '.m4a', '.webm')):
            try:
                os.remove(os.path.join(temp_dir, file))
            except:
                pass

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8080)