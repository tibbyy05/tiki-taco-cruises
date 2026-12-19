import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import SEO from '../components/SEO';
import AdminNav from '../components/AdminNav';
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, GripVertical, Trash2 } from 'lucide-react';
import ConfirmDialog from '../components/ConfirmDialog';
import { supabase, CLIENT_ID } from '../lib/supabase';
import { compressImage } from '../lib/compressImage';
import { useAuth } from '../context/AuthContext';

interface GalleryPhoto {
  id: string;
  image_url: string;
  caption: string | null;
  display_order: number;
}

export default function AdminGallery() {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set());
  const [captionDrafts, setCaptionDrafts] = useState<Record<string, string>>({});
  const [savedCaptionId, setSavedCaptionId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<GalleryPhoto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  // Drag-to-reorder: a card only becomes draggable while its grip handle is
  // pressed, so typing in the caption box still selects text normally.
  const [armedId, setArmedId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [isSavingOrder, setIsSavingOrder] = useState(false);

  const maxDisplayOrder = useMemo(() => (
    photos.reduce((max, photo) => Math.max(max, photo.display_order), 0)
  ), [photos]);

  useEffect(() => {
    const fetchPhotos = async () => {
      setIsLoading(true);
      setErrorMessage('');

      const { data, error } = await supabase
        .from('gallery_photos')
        .select('id, image_url, caption, display_order')
        .eq('client_id', CLIENT_ID)
        .order('display_order', { ascending: false });

      if (error) {
        setErrorMessage('Unable to load gallery photos.');
      } else {
        setPhotos(data ?? []);
        const draftState: Record<string, string> = {};
        data?.forEach((photo) => {
          draftState[photo.id] = photo.caption ?? '';
        });
        setCaptionDrafts(draftState);
      }

      setIsLoading(false);
    };

    fetchPhotos();
  }, []);

  if (!user) {
    return <Navigate to="/admin" replace />;
  }

  const refreshPhotos = async () => {
    const { data } = await supabase
      .from('gallery_photos')
      .select('id, image_url, caption, display_order')
      .eq('client_id', CLIENT_ID)
      .order('display_order', { ascending: false });

    setPhotos(data ?? []);
    const draftState: Record<string, string> = {};
    data?.forEach((photo) => {
      draftState[photo.id] = photo.caption ?? '';
    });
    setCaptionDrafts(draftState);
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleUploadFiles = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    if (!files.length) return;

    setIsUploading(true);
    setErrorMessage('');
    setSuccessMessage('');

    let nextOrder = maxDisplayOrder + 1;
    const failures: string[] = [];
    const newIds: string[] = [];

    for (const rawFile of files) {
      // Phone photos arrive at up to ~6 MB; shrink images before upload so
      // the public gallery stays fast. Videos pass through untouched.
      const file = await compressImage(rawFile);
      const safeName = file.name.replace(/\s+/g, '_');
      const filePath = `${CLIENT_ID}/${Date.now()}_${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from('gallery-photos')
        .upload(filePath, file, {
          contentType: file.type,
          upsert: false
        });

      if (uploadError) {
        console.error('Storage upload failed:', uploadError);
        failures.push(`${file.name}: storage upload — ${uploadError.message}`);
        continue;
      }

      const { data: publicUrlData } = supabase
        .storage
        .from('gallery-photos')
        .getPublicUrl(filePath);

      const publicUrl = publicUrlData.publicUrl;

      const { data: inserted, error: insertError } = await supabase
        .from('gallery_photos')
        .insert({
          client_id: CLIENT_ID,
          image_url: publicUrl,
          display_order: nextOrder,
          caption: null
        })
        .select('id')
        .single();

      if (insertError) {
        console.error('DB insert failed:', insertError);
        failures.push(`${file.name}: ${insertError.message}`);
        await supabase.storage.from('gallery-photos').remove([filePath]);
        continue;
      }

      if (inserted?.id) newIds.push(inserted.id);
      nextOrder += 1;
    }

    event.target.value = '';
    setIsUploading(false);
    if (failures.length) {
      setErrorMessage(`${failures.length} of ${files.length} failed. ${failures[0]}`);
    }
    await refreshPhotos();

    if (newIds.length) {
      setSuccessMessage(`Uploaded ${newIds.length} new ${newIds.length === 1 ? 'item' : 'items'} — showing at the top.`);
      setHighlightedIds(new Set(newIds));
      setTimeout(() => {
        const firstNew = document.getElementById(`gallery-card-${newIds[0]}`);
        firstNew?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
      setTimeout(() => {
        setHighlightedIds(new Set());
        setSuccessMessage('');
      }, 6000);
    }
  };


  const handleCaptionBlur = async (photo: GalleryPhoto) => {
    const newCaption = captionDrafts[photo.id]?.trim() ?? '';
    if ((photo.caption ?? '') === newCaption) return;

    const { error } = await supabase
      .from('gallery_photos')
      .update({ caption: newCaption.length ? newCaption : null })
      .eq('id', photo.id);

    if (error) {
      setErrorMessage('That caption didn’t save. Please try again.');
      return;
    }
    setPhotos((prev) => prev.map((p) => (p.id === photo.id ? { ...p, caption: newCaption || null } : p)));
    setSavedCaptionId(photo.id);
    setTimeout(() => setSavedCaptionId((current) => (current === photo.id ? null : current)), 2500);
  };

  const extractStoragePath = (imageUrl: string) => {
    const marker = '/object/public/gallery-photos/';
    const index = imageUrl.indexOf(marker);
    return index >= 0 ? imageUrl.slice(index + marker.length) : '';
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setIsDeleting(true);

    const storagePath = extractStoragePath(pendingDelete.image_url);
    if (storagePath) {
      await supabase.storage.from('gallery-photos').remove([storagePath]);
    }

    await supabase.from('gallery_photos').delete().eq('id', pendingDelete.id);
    await refreshPhotos();
    setIsDeleting(false);
    setPendingDelete(null);
  };

  // Save a new order. The site shows the highest display_order first, so the
  // first card gets the biggest number. Only rows whose number changed are written.
  const saveOrder = async (next: GalleryPhoto[]) => {
    const total = next.length;
    const renumbered = next.map((photo, i) => ({ ...photo, display_order: total - i }));
    const changed = renumbered.filter((photo) => {
      const before = photos.find((p) => p.id === photo.id);
      return before?.display_order !== photo.display_order;
    });
    setPhotos(renumbered);
    if (!changed.length) return;

    setIsSavingOrder(true);
    setErrorMessage('');
    const results = await Promise.all(
      changed.map((photo) =>
        supabase.from('gallery_photos').update({ display_order: photo.display_order }).eq('id', photo.id)
      )
    );
    setIsSavingOrder(false);

    if (results.some((r) => r.error)) {
      setErrorMessage('The new order didn’t fully save. Please refresh the page and try again.');
      await refreshPhotos();
      return;
    }
    setSuccessMessage('New order saved. The website gallery now shows photos in this order.');
    setTimeout(() => setSuccessMessage(''), 4000);
  };

  const moveTo = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= photos.length || fromIndex === toIndex) return;
    const next = [...photos];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    saveOrder(next);
  };

  const handleDrop = (targetId: string) => {
    const from = photos.findIndex((p) => p.id === dragId);
    const to = photos.findIndex((p) => p.id === targetId);
    setDragId(null);
    setOverId(null);
    setArmedId(null);
    if (from >= 0 && to >= 0) moveTo(from, to);
  };

  return (
    <>
      <SEO
        title="Photos | Tiki Taco Cruises Admin"
        description="Gallery management for Tiki Taco Cruises."
        noindex={true}
      />
      <div className="min-h-screen bg-sand px-4 py-6 sm:py-10 lg:pl-72 lg:pr-8">
        <div className="max-w-6xl mx-auto lg:mx-0 lg:max-w-[1400px]">
          <AdminNav
            title="Photo Gallery"
            actions={
              <button
                onClick={handleUploadClick}
                disabled={isUploading}
                className="bg-coral hover:bg-coral/90 text-white px-5 py-2.5 rounded-full font-semibold transition-all duration-300 hover:scale-105 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isUploading ? 'Uploading...' : 'Add Photos or Videos'}
              </button>
            }
          />

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
            multiple
            onChange={handleUploadFiles}
            className="hidden"
          />

          {!isLoading && photos.length > 0 && (
            <p className="mb-6 -mt-4 text-gray-700">
              These {photos.length} photos and videos show on the website in this order.{' '}
              <span className="hidden md:inline">Drag a card by its handle, or use the arrows, to move it.</span>
              <span className="md:hidden">Use the arrows on a card to move it.</span>
              {isSavingOrder && <span className="ml-2 text-teal font-semibold">Saving order…</span>}
            </p>
          )}

          {errorMessage && (
            <div className="mb-6 rounded-lg border border-coral/30 bg-coral/10 text-coral px-4 py-3">
              {errorMessage}
            </div>
          )}

          {successMessage && !errorMessage && (
            <div className="mb-6 rounded-lg border border-teal/40 bg-teal/10 text-navy px-4 py-3 text-sm">
              {successMessage}
            </div>
          )}

          {isLoading ? (
            <div className="text-center text-navy py-16">Loading...</div>
          ) : photos.length === 0 ? (
            <div className="bg-white rounded-2xl shadow-lg border border-navy/10 p-10 text-center">
              <h2 className="text-xl font-semibold text-navy mb-2">No photos yet</h2>
              <p className="text-gray-700 mb-6">Add photos or videos from your boat trips to show them on the website.</p>
              <button
                onClick={handleUploadClick}
                className="inline-flex bg-coral hover:bg-coral/90 text-white px-5 py-2.5 rounded-full font-semibold transition-all duration-300 hover:scale-105"
              >
                Add Photos or Videos
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {photos.map((photo, index) => {
                const isVideo = /\.(mp4|mov|webm)$/i.test(photo.image_url);
                const isDropTarget = overId === photo.id && dragId !== photo.id;
                return (
                <div
                  key={photo.id}
                  id={`gallery-card-${photo.id}`}
                  draggable={armedId === photo.id}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    setDragId(photo.id);
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setOverId(null);
                    setArmedId(null);
                  }}
                  onDragOver={(event) => {
                    if (!dragId) return;
                    event.preventDefault();
                    if (overId !== photo.id) setOverId(photo.id);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    handleDrop(photo.id);
                  }}
                  className={`bg-white rounded-2xl shadow-lg overflow-hidden transition-all duration-300 ${
                    dragId === photo.id ? 'opacity-40' : ''
                  } ${
                    isDropTarget
                      ? 'border-2 border-teal ring-4 ring-teal/30 scale-[1.02]'
                      : highlightedIds.has(photo.id)
                        ? 'border-2 border-coral ring-4 ring-coral/30'
                        : 'border border-navy/10'
                  }`}
                >
                  <div className="relative">
                    {isVideo ? (
                      <video
                        src={photo.image_url}
                        controls
                        muted
                        preload="metadata"
                        style={{ width: '100%', height: '200px', objectFit: 'cover' }}
                      />
                    ) : (
                      <img
                        src={photo.image_url}
                        alt={photo.caption ?? 'Gallery photo'}
                        loading="lazy"
                        draggable={false}
                        className="w-full h-[200px] object-cover"
                      />
                    )}
                    <span className="absolute top-3 left-3 bg-navy/80 text-white text-xs font-bold px-2.5 py-1 rounded-full">
                      #{index + 1}{isVideo ? ' · Video' : ''}
                    </span>
                    <button
                      onClick={() => setPendingDelete(photo)}
                      className="absolute top-3 right-3 bg-white/90 hover:bg-coral text-navy hover:text-white rounded-full p-2 transition-colors"
                      aria-label="Delete photo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-4 space-y-3">
                    <div className="relative">
                      <input
                        type="text"
                        value={captionDrafts[photo.id] ?? ''}
                        onChange={(event) => setCaptionDrafts((prev) => ({
                          ...prev,
                          [photo.id]: event.target.value
                        }))}
                        onBlur={() => handleCaptionBlur(photo)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                        }}
                        placeholder="Add a caption (optional)"
                        aria-label="Caption"
                        className="w-full text-sm text-gray-700 border border-navy/10 rounded-lg px-3 py-2 pr-20 focus:outline-none focus:ring-2 focus:ring-teal"
                      />
                      {savedCaptionId === photo.id && (
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-teal inline-flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" /> Saved
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onMouseDown={() => setArmedId(photo.id)}
                        onMouseUp={() => setArmedId(null)}
                        className="hidden md:inline-flex items-center gap-1.5 text-sm text-navy/70 hover:text-navy cursor-grab active:cursor-grabbing px-2 py-1.5 -ml-2 rounded-lg hover:bg-sand"
                        aria-label="Drag to reorder"
                      >
                        <GripVertical className="w-5 h-5" />
                        Drag to move
                      </button>
                      <div className="flex items-center gap-2 md:ml-auto">
                        <button
                          onClick={() => moveTo(index, index - 1)}
                          disabled={index === 0 || isSavingOrder}
                          className="p-3 sm:p-2 rounded-lg border border-navy/10 text-navy hover:border-coral hover:text-coral transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          aria-label="Move earlier"
                          title="Move earlier"
                        >
                          <ChevronUp className="w-4 h-4 sm:hidden" /><ChevronLeft className="w-4 h-4 hidden sm:block" />
                        </button>
                        <button
                          onClick={() => moveTo(index, index + 1)}
                          disabled={index === photos.length - 1 || isSavingOrder}
                          className="p-3 sm:p-2 rounded-lg border border-navy/10 text-navy hover:border-coral hover:text-coral transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          aria-label="Move later"
                          title="Move later"
                        >
                          <ChevronDown className="w-4 h-4 sm:hidden" /><ChevronRight className="w-4 h-4 hidden sm:block" />
                        </button>
                        {index !== 0 && (
                          <button
                            onClick={() => moveTo(index, 0)}
                            disabled={isSavingOrder}
                            className="px-3 py-3 sm:py-2 rounded-lg border border-navy/10 text-navy text-xs font-semibold hover:border-coral hover:text-coral transition-colors disabled:opacity-40"
                          >
                            Move to first
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
              })}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={!!pendingDelete}
        title="Delete this photo?"
        message="It will be removed from the website gallery. This can’t be undone."
        confirmLabel="Delete"
        danger
        busy={isDeleting}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
