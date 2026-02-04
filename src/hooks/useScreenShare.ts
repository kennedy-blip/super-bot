import { useState, useCallback } from 'react';
import { Attachment } from '@/types';

export function useScreenShare() {
  const [isSharing, setIsSharing] = useState(false);

  const captureScreen = useCallback(async (): Promise<Attachment | null> => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { 
          displaySurface: 'monitor'
        } as any
      });

      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();

      // Wait for video to be ready
      await new Promise(resolve => setTimeout(resolve, 100));

      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0);

      // Stop all tracks
      stream.getTracks().forEach(track => track.stop());

      const base64 = canvas.toDataURL('image/png');
      
      const attachment: Attachment = {
        id: Date.now().toString(),
        type: 'screen',
        name: `Screenshot ${new Date().toLocaleTimeString()}`,
        url: base64,
        mimeType: 'image/png',
        base64
      };

      return attachment;
    } catch (err) {
      console.error('Screen capture failed:', err);
      return null;
    } finally {
      setIsSharing(false);
    }
  }, []);

  const startScreenShare = useCallback(async () => {
    setIsSharing(true);
    return captureScreen();
  }, [captureScreen]);

  return { startScreenShare, isSharing };
}
