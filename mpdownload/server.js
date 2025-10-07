const express = require('express');
const cors = require('cors');
const ytdl = require('ytdl-core');
const ffmpeg = require('fluent-ffmpeg');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Create temp directory if not exists
const tempDir = path.join(__dirname, 'temp');
if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
}

// Quality mapping
const qualityMap = {
    highest: 'highest',
    high: 'high',
    medium: 'medium',
    low: 'low'
};

// Download endpoint
app.post('/download', async (req, res) => {
    try {
        const { url, format, quality } = req.body;

        if (!url || !ytdl.validateURL(url)) {
            return res.status(400).json({ error: 'URL tidak valid' });
        }

        // Get video info
        const info = await ytdl.getInfo(url);
        const videoTitle = info.videoDetails.title.replace(/[^\w\s]/gi, '').trim();
        
        let filePath, fileName;

        if (format === 'mp4') {
            // Download as MP4
            fileName = `${videoTitle}.mp4`;
            filePath = path.join(tempDir, fileName);
            
            const videoStream = ytdl(url, {
                quality: qualityMap[quality],
                filter: 'audioandvideo'
            });

            res.setHeader('Content-Type', 'video/mp4');
            res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
            
            videoStream.pipe(res);
            
        } else if (format === 'mp3') {
            // Download and convert to MP3
            fileName = `${videoTitle}.mp3`;
            filePath = path.join(tempDir, fileName);
            
            const audioStream = ytdl(url, {
                quality: 'highestaudio',
                filter: 'audioonly'
            });

            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
            
            const ffmpegProcess = ffmpeg(audioStream)
                .audioBitrate(192)
                .toFormat('mp3')
                .on('error', (err) => {
                    console.error('FFmpeg error:', err);
                    if (!res.headersSent) {
                        res.status(500).json({ error: 'Konversi gagal' });
                    }
                })
                .on('end', () => {
                    console.log('Conversion finished');
                });

            ffmpegProcess.pipe(res, { end: true });
        }

    } catch (error) {
        console.error('Download error:', error);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Gagal mendownload video' });
        }
    }
});

// Get video info endpoint
app.post('/info', async (req, res) => {
    try {
        const { url } = req.body;
        
        if (!url || !ytdl.validateURL(url)) {
            return res.status(400).json({ error: 'URL tidak valid' });
        }

        const info = await ytdl.getInfo(url);
        
        const formats = info.formats
            .filter(format => format.qualityLabel)
            .map(format => ({
                quality: format.qualityLabel,
                itag: format.itag,
                mimeType: format.mimeType
            }));

        res.json({
            title: info.videoDetails.title,
            author: info.videoDetails.author.name,
            length: info.videoDetails.lengthSeconds,
            thumbnail: info.videoDetails.thumbnails[0].url,
            formats: formats
        });

    } catch (error) {
        console.error('Info error:', error);
        res.status(500).json({ error: 'Gagal mendapatkan informasi video' });
    }
});

// Clean temp files periodically
setInterval(() => {
    fs.readdir(tempDir, (err, files) => {
        if (err) return;
        
        files.forEach(file => {
            const filePath = path.join(tempDir, file);
            fs.unlink(filePath, err => {
                if (err) console.error('Error deleting temp file:', err);
            });
        });
    });
}, 3600000); // Clean every hour

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});