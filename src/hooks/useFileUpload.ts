import { useCallback } from 'react';
import { Attachment } from '@/types';

export function useFileUpload() {
  const processFile = useCallback(async (file: File): Promise<Attachment> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      
      reader.onload = () => {
        const base64 = reader.result as string;
        let type: 'image' | 'video' | 'file' = 'file';
        
        if (file.type.startsWith('image/')) {
          type = 'image';
        } else if (file.type.startsWith('video/')) {
          type = 'video';
        }

        resolve({
          id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
          type,
          name: file.name,
          url: base64,
          mimeType: file.type,
          base64
        });
      };

      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
  }, []);

  const handleFileSelect = useCallback(async (files: FileList | null): Promise<Attachment[]> => {
    if (!files || files.length === 0) return [];

    const attachments: Attachment[] = [];
    
    for (let i = 0; i < files.length; i++) {
      try {
        const attachment = await processFile(files[i]);
        attachments.push(attachment);
      } catch (err) {
        console.error('Failed to process file:', files[i].name, err);
      }
    }

    return attachments;
  }, [processFile]);

  const handleFolderSelect = useCallback(async (files: FileList | null): Promise<Attachment[]> => {
    return handleFileSelect(files);
  }, [handleFileSelect]);

  return { handleFileSelect, handleFolderSelect };
}
