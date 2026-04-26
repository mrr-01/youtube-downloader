/**
 * YouTube Downloader - Main Application Logic
 * Handles UI interactions, form validation, download requests, and user feedback
 */

// DOM Elements
const urlInput = document.getElementById('url');
const typeSelect = document.getElementById('type');
const qualitySelect = document.getElementById('quality');
const audioFormatSelect = document.getElementById('audio_format');
const audioGroup = document.getElementById('audio_format_group');
const downloadBtn = document.getElementById('downloadBtn');
const statusContainer = document.getElementById('statusContainer');
const videoInfoPanel = document.getElementById('videoInfoPanel');

// State
let isDownloading = false;
let previewTimeout = null;

/**
 * Helper: Escape HTML to prevent XSS
 */
function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>]/g, function(m) {
        if (m === '&') return '&amp;';
        if (m === '<') return '&lt;';
        if (m === '>') return '&gt;';
        return m;
    });
}

/**
 * Clear all status messages
 */
function clearStatus() {
    statusContainer.innerHTML = '';
}

/**
 * Display a message to the user
 * @param {string} message - The message text
 * @param {string} type - 'error', 'success', 'info', or 'loading'
 * @param {boolean} isPersistent - If true, message won't auto-clear
 */
function showMessage(message, type = 'info', isPersistent = false) {
    clearStatus();
    
    if (type === 'loading') {
        statusContainer.innerHTML = `
            <div class="loading-spinner">
                <div class="spinner"></div>
                <span>${escapeHtml(message)}</span>
            </div>
        `;
    } else {
        const icons = {
            error: '⚠️',
            success: '✅',
            info: 'ℹ️'
        };
        const icon = icons[type] || 'ℹ️';
        statusContainer.innerHTML = `
            <div class="alert alert-${type}">
                <span>${icon}</span>
                <span>${escapeHtml(message)}</span>
            </div>
        `;
    }
    
    // Auto-clear non-loading, non-persistent messages after 5 seconds
    if (!isPersistent && type !== 'loading') {
        setTimeout(() => {
            const currentMsg = statusContainer.querySelector(`.alert-${type}`);
            if (currentMsg && currentMsg.innerText.includes(message.substring(0, 30))) {
                if (!statusContainer.innerHTML.includes('Download started')) {
                    // Only clear if it's not a success download message
                    if (type !== 'success') {
                        clearStatus();
                    }
                }
            }
        }, 5000);
    }
}

/**
 * Toggle audio format selector visibility based on selected type
 */
function toggleAudioFormat() {
    const isAudio = typeSelect.value === 'audio';
    audioGroup.style.display = isAudio ? 'block' : 'none';
}

/**
 * Fetch and display video preview information
 * @param {string} url - YouTube video URL
 */
async function fetchVideoPreview(url) {
    if (!url || (!url.includes('youtube.com') && !url.includes('youtu.be'))) {
        videoInfoPanel.classList.add('hidden');
        return null;
    }
    
    try {
        const infoUrl = `/info?url=${encodeURIComponent(url)}`;
        const response = await fetch(infoUrl);
        
        if (response.ok) {
            const data = await response.json();
            if (data && data.title) {
                let durationStr = '';
                if (data.duration) {
                    const mins = Math.floor(data.duration / 60);
                    const secs = data.duration % 60;
                    durationStr = `${mins}:${secs.toString().padStart(2, '0')}`;
                }
                
                videoInfoPanel.innerHTML = `
                    <div class="flex-between">
                        <span><strong>🎞️ Title:</strong> ${escapeHtml(data.title.substring(0, 70))}${data.title.length > 70 ? '...' : ''}</span>
                        ${durationStr ? `<span class="badge">⏱️ ${durationStr}</span>` : ''}
                    </div>
                    ${data.thumbnail ? `<div style="margin-top: 8px;"><img src="${escapeHtml(data.thumbnail)}" style="max-width:100%; border-radius:12px; max-height:90px; object-fit:cover;" alt="thumbnail"></div>` : ''}
                    <hr>
                    <span style="font-size:0.7rem;">✨ Ready to download</span>
                `;
                videoInfoPanel.classList.remove('hidden');
                return data;
            }
        }
        videoInfoPanel.classList.add('hidden');
        return null;
    } catch (err) {
        console.warn('Preview fetch failed:', err);
        videoInfoPanel.classList.add('hidden');
        return null;
    }
}

/**
 * Check if backend server is reachable
 */
async function checkBackendHealth() {
    try {
        const res = await fetch('/');
        if (!res.ok) {
            showMessage('⚠️ Backend API is not responding properly. Make sure server is running on port 8080', 'error');
        } else {
            console.log('✅ Backend reachable');
        }
    } catch (err) {
        showMessage('⚠️ Cannot connect to backend. Please start server with `python main.py` on port 8080', 'error');
    }
}

/**
 * Validate YouTube URL
 * @param {string} url - The URL to validate
 * @returns {boolean} - True if valid YouTube URL
 */
function isValidYouTubeUrl(url) {
    if (!url) return false;
    const youtubePattern = /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+$/;
    return youtubePattern.test(url);
}

/**
 * Handle the download process
 */
async function handleDownload() {
    // Prevent multiple simultaneous downloads
    if (isDownloading) {
        showMessage('Download already in progress, please wait...', 'info');
        return;
    }
    
    const url = urlInput.value.trim();
    
    // Validate URL
    if (!url) {
        showMessage('Please enter a valid YouTube URL', 'error');
        return;
    }
    
    if (!isValidYouTubeUrl(url)) {
        showMessage('⛔ Only YouTube URLs are supported (youtube.com or youtu.be)', 'error');
        return;
    }
    
    const type = typeSelect.value;
    const quality = qualitySelect.value;
    const audioFormat = audioFormatSelect.value;
    
    // Set downloading state
    isDownloading = true;
    const originalBtnText = downloadBtn.innerHTML;
    downloadBtn.innerHTML = '<div class="spinner" style="width:18px;height:18px;"></div> Processing...';
    downloadBtn.disabled = true;
    
    // Show loading message
    showMessage(
        `⏳ Preparing download: ${type === 'video' ? 'Video' : 'Audio'} (${quality}${type === 'audio' ? ', ' + audioFormat : ''})...`,
        'loading'
    );
    
    // Build download URL
    const downloadUrl = `/download?url=${encodeURIComponent(url)}&format_type=${type}&quality=${quality}&audio_format=${audioFormat}`;
    
    try {
        // Use fetch to properly handle errors
        const response = await fetch(downloadUrl, {
            method: 'GET',
            headers: {
                'Accept': 'application/json, video/mp4, audio/*, */*'
            }
        });
        
        if (!response.ok) {
            let errorMsg = `Download failed (${response.status})`;
            try {
                const errorData = await response.json();
                errorMsg = errorData.detail || errorData.message || errorMsg;
            } catch (e) {
                // If response is not JSON, try text
                try {
                    const textError = await response.text();
                    if (textError) errorMsg = textError.substring(0, 200);
                } catch (ignore) {}
            }
            throw new Error(errorMsg);
        }
        
        // Get the blob from response
        const blob = await response.blob();
        
        // Extract filename from Content-Disposition header if available
        const contentDisposition = response.headers.get('content-disposition');
        let filename = `youtube_${type}_${Date.now()}.${type === 'audio' ? audioFormat : 'mp4'}`;
        if (contentDisposition && contentDisposition.includes('filename=')) {
            const match = contentDisposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
            if (match && match[1]) {
                filename = match[1].replace(/['"]/g, '');
            }
        }
        
        // Create download link and trigger download
        const downloadLink = document.createElement('a');
        const blobUrl = URL.createObjectURL(blob);
        downloadLink.href = blobUrl;
        downloadLink.download = filename;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);
        URL.revokeObjectURL(blobUrl);
        
        // Success message
        showMessage(`✅ Download started! File: ${filename}`, 'success');
        
        // Clear preview after successful download (optional)
        setTimeout(() => {
            if (videoInfoPanel && !videoInfoPanel.classList.contains('hidden')) {
                // Keep preview visible, but we can leave it
            }
        }, 500);
        
    } catch (err) {
        console.error('Download error:', err);
        
        let finalErrMsg = err.message || 'Unknown error while contacting server.';
        
        // Provide user-friendly error messages
        if (finalErrMsg.includes('Failed to fetch') || finalErrMsg.includes('NetworkError')) {
            finalErrMsg = '❌ Network error: Cannot reach backend. Make sure server is running on port 8080.';
        } else if (finalErrMsg.includes('404')) {
            finalErrMsg = '❌ Download endpoint not found. Check backend routing.';
        } else if (finalErrMsg.includes('410') || finalErrMsg.includes('Gone')) {
            finalErrMsg = '❌ Video may be unavailable or private.';
        } else if (finalErrMsg.toLowerCase().includes('ffmpeg')) {
            finalErrMsg = '❌ FFmpeg not installed on server. Required for audio conversion.';
        }
        
        showMessage(finalErrMsg, 'error');
    } finally {
        // Reset button state
        isDownloading = false;
        downloadBtn.innerHTML = originalBtnText;
        downloadBtn.disabled = false;
    }
}

/**
 * Debounced URL input handler for preview
 */
function onUrlInput(e) {
    const val = e.target.value.trim();
    clearTimeout(previewTimeout);
    
    if (val && (val.includes('youtube.com') || val.includes('youtu.be'))) {
        previewTimeout = setTimeout(() => fetchVideoPreview(val), 600);
    } else {
        videoInfoPanel.classList.add('hidden');
    }
}

/**
 * Validate URL on blur
 */
function onUrlBlur() {
    const val = urlInput.value.trim();
    if (val && !isValidYouTubeUrl(val)) {
        showMessage('URL does not look like a valid YouTube link', 'info');
        setTimeout(() => {
            if (statusContainer.innerHTML.includes('YouTube link')) {
                clearStatus();
            }
        }, 3000);
    }
}

/**
 * Initialize event listeners
 */
function initEventListeners() {
    typeSelect.addEventListener('change', toggleAudioFormat);
    urlInput.addEventListener('input', onUrlInput);
    urlInput.addEventListener('blur', onUrlBlur);
    downloadBtn.addEventListener('click', handleDownload);
}

/**
 * Initialize the application
 */
async function init() {
    initEventListeners();
    toggleAudioFormat();
    
    // Check backend health after a short delay
    setTimeout(() => {
        checkBackendHealth();
    }, 500);
}

// Start the application when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}