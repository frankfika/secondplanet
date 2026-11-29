import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { cropPoster, PosterUploadButton } from './PosterUploadButton';
import { uploadsApi } from '../../../lib/uploadsApi';

vi.mock('../../../lib/uploadsApi', () => ({ uploadsApi: { upload: vi.fn() } }));
const drawImage = vi.fn();
const revoke = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('Image', class {
    naturalWidth = 2000;
    naturalHeight = 1000;
    onload = () => {};
    set src(_value: string) { this.onload(); }
  });
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:poster';
    static revokeObjectURL = revoke;
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(new Blob(['pixels'], { type: 'image/png' })));
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('poster cropping', () => {
  it('crops the landscape slot at its center and encodes a PNG upload', async () => {
    const file = await cropPoster(new File(['image'], 'poster.jpg', { type: 'image/jpeg' }), 1.6);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 200, 0, 1600, 1000, 0, 0, 1600, 1000);
    expect(file.name).toBe('poster-cropped.png');
    expect(file.type).toBe('image/png');
    expect(revoke).toHaveBeenCalledWith('blob:poster');
  });

  it('respects the chosen focus when cropping a portrait from a wide source', async () => {
    await cropPoster(new File(['image'], 'poster.png', { type: 'image/png' }), 0.75, 1, 0.5);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 1250, 0, 750, 1000, 0, 0, 750, 1000);
  });

  it('waits for crop confirmation before uploading and preserves the previous image on cancellation', async () => {
    const onUploaded = vi.fn();
    render(<PosterUploadButton scope="hackathon-banner" label="上传海报" existingUrl="/old.png" onUploaded={onUploaded} onClear={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('上传海报'), { target: { files: [new File(['image'], 'test.png', { type: 'image/png' })] } });
    expect(await screen.findByAltText('裁剪预览')).toBeInTheDocument();
    expect(uploadsApi.upload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '取消裁剪' }));
    await waitFor(() => expect(screen.queryByAltText('裁剪预览')).not.toBeInTheDocument());
    expect(onUploaded).not.toHaveBeenCalled();
  });

  it('uploads the cropped file and only updates the saved URL after success', async () => {
    vi.mocked(uploadsApi.upload).mockResolvedValue({ publicUrl: '/cropped.png' } as never);
    const onUploaded = vi.fn();
    render(<PosterUploadButton scope="hackathon-portrait-banner" refId="h1" label="上传海报" existingUrl="" onUploaded={onUploaded} onClear={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('上传海报'), { target: { files: [new File(['image'], 'test.png', { type: 'image/png' })] } });
    fireEvent.click(await screen.findByRole('button', { name: '确认裁剪并上传' }));
    await waitFor(() => expect(onUploaded).toHaveBeenCalledWith('/cropped.png'));
    expect(uploadsApi.upload).toHaveBeenCalledWith(expect.objectContaining({ scope: 'hackathon-portrait-banner', refId: 'h1', file: expect.any(File) }));
  });
  it('ignores a late upload response after leaving the editor', async () => {
    let resolveUpload!: (value: Awaited<ReturnType<typeof uploadsApi.upload>>) => void;
    vi.mocked(uploadsApi.upload).mockReturnValue(new Promise((resolve) => { resolveUpload = resolve; }));
    const onUploaded = vi.fn();
    const { unmount } = render(<PosterUploadButton scope="hackathon-banner" label="上传海报" existingUrl="" onUploaded={onUploaded} onClear={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('上传海报'), { target: { files: [new File(['image'], 'test.png', { type: 'image/png' })] } });
    fireEvent.click(await screen.findByRole('button', { name: '确认裁剪并上传' }));
    await waitFor(() => expect(uploadsApi.upload).toHaveBeenCalled());
    const signal = vi.mocked(uploadsApi.upload).mock.calls[0][0].signal;
    unmount();
    expect(signal?.aborted).toBe(true);
    await act(async () => resolveUpload({ publicUrl: '/late.png' } as never));
    expect(onUploaded).not.toHaveBeenCalled();
  });

});
