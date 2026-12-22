"use client";

import { useEffect, useState, useRef } from "react";
import { supabase } from "@/lib/supabaseClient";
import { uploadToCloudinary } from "@/lib/uploadToCloudinary";
import { VideoCover, TikTokPlayer } from "@/components/TikTokVideo";
import { attachTikTokMedia, getTikTokAttachment, parseTikTok, resolveTikTok } from "@/lib/tiktok";
import TikTokIcon from "@/components/icons/TikTokIcon";
import { getOptimizedUrl } from "@/lib/cloudinary";
import { readVideoMetadata, validateVideoMetadata } from "@/lib/mediaValidation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { 
  Pencil, Trash2, Plus, Upload,
  Loader2, X, Save 
} from "lucide-react";
import { m, AnimatePresence } from "framer-motion";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

type Category = { id: string; name: string; };
type Portfolio = {
  id: string;
  title: string;
  description: string;
  image_url: string;
  category_id?: string;
  categories: { name: string }[] | null;
  media_type?: "image" | "video";
};

type PortfolioRow = Omit<Portfolio, "categories"> & {
  categories: { name: string } | { name: string }[] | null;
};

function TikTokAttachment({ existing }: { existing?: string }) {
  const current = existing && getTikTokAttachment(existing);
  return (
    <div className="space-y-2">
      <Label htmlFor="attachment">Foto de portada o video original (opcional)</Label>
      <Input id="attachment" type="file" name="attachment" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" />
      <p className="text-xs text-[#524F4A]">Foto de hasta 5 MB o video MP4/WebM de hasta 50 MB. Con el original, el video se reproduce desde Cloudinary y TikTok queda como respaldo.</p>
      {current && <label className="flex gap-2 text-sm">
        <input type="checkbox" name="remove-media" /> Quitar {current.type === "video" ? "video original" : "portada"} del proyecto
      </label>}
    </div>
  );
}

async function projectLink(link: string, form: FormData, previous?: string, progress?: (percent: number) => void) {
  const video = await resolveTikTok(link);
  const file = form.get("attachment");
  if (!(file instanceof File) || !file.size) {
    if (previous && parseTikTok(previous)?.id === video.id && !form.has("remove-media")) {
      const media = getTikTokAttachment(previous);
      if (media) return attachTikTokMedia(video.url, media.src);
    }
    return video.url;
  }
  if (!["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm"].includes(file.type)) {
    throw new Error("Elige una imagen JPG, PNG o WebP, o un video MP4 o WebM.");
  }
  const limit = file.type.startsWith("video/") ? 50 : 5;
  if (file.size > limit * 1024 * 1024) throw new Error(`El archivo debe pesar como máximo ${limit} MB.`);
  const upload = await uploadToCloudinary(file, progress);
  return attachTikTokMedia(video.url, upload.secureUrl);
}

const AdminPortfolio = () => {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [useLink, setUseLink] = useState(false);
  const [link, setLink] = useState("");
  const [resolved, setResolved] = useState("");
  const [linkError, setLinkError] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    if (!useLink || !link) return;
    let active = true;
    const timer = setTimeout(() => {
      resolveTikTok(link).then(video => {
        if (active) setResolved(video.url);
      }).catch(error => {
        if (active) setLinkError(error.message);
      });
    }, 350);
    return () => { active = false; clearTimeout(timer); };
  }, [link, useLink]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [hasMediaColumns, setHasMediaColumns] = useState(true);
  
  // Estados para Edición
  const [editingItem, setEditingItem] = useState<Portfolio | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    fetchCategories();
    fetchPortfolios();
  }, []);

  useEffect(() => {
    return () => {
      if (imagePreview?.startsWith("blob:")) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

  const fetchCategories = async () => {
    const { data } = await supabase.from("categories").select("id, name").order("name");
    if (data?.length) {
      setCategories(data);
      setSelectedCategory(data[0].id);
    }
  };

  const fetchPortfolios = async () => {
    const { data } = await supabase.from("portfolios").select("*, categories ( name )").order("created_at", { ascending: false });
    if (data?.[0]) setHasMediaColumns("media_type" in data[0]);
    const safeData = ((data ?? []) as PortfolioRow[]).map((p) => ({
      ...p,
      media_type: p.image_url.match(/\.(mp4|mov|webm)(?:\?.*)?$/i) ? "video" as const : "image" as const,
      categories: Array.isArray(p.categories)
        ? p.categories
        : p.categories
          ? [p.categories]
          : [],
    }));
    setPortfolios(safeData);
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Validar peso: 10MB máximo para videos, 5MB para imágenes
      const isVideo = file.type.startsWith("video/");
      const maxSize = isVideo ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
      
      if (file.size > maxSize) {
        toast({
          title: "Archivo muy pesado",
          description: isVideo 
            ? "Para óptimo rendimiento, los videos deben pesar máx 10MB (ideal 5 segundos)." 
            : "Las imágenes deben pesar menos de 5MB.",
          variant: "destructive"
        });
        e.target.value = ""; // reset input
        return;
      }

      if (isVideo) {
        try {
          const validationError = validateVideoMetadata(await readVideoMetadata(file));
          if (validationError) {
            toast({ title: "Video no compatible", description: validationError, variant: "destructive" });
            e.target.value = "";
            return;
          }
        } catch (error) {
          toast({ title: "Video no válido", description: error instanceof Error ? error.message : "No se pudo analizar.", variant: "destructive" });
          e.target.value = "";
          return;
        }
      }

      setImageFile(file);
      if (imagePreview?.startsWith("blob:")) {
        URL.revokeObjectURL(imagePreview);
      }
      // Usar objectURL es más rápido y no satura memoria con videos
      const previewUrl = URL.createObjectURL(file);
      setImagePreview(previewUrl);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!useLink && !imageFile) {
      toast({ title: "Selecciona una imagen o un video.", variant: "destructive" });
      return;
    }
    setIsSubmitting(true);
    setUploadProgress(0);

    const formData = new FormData(e.currentTarget);
    const title = formData.get("name") as string;
    const description = formData.get("description") as string;

    try {
      const upload = useLink
        ? { secureUrl: await projectLink(resolved || link, formData, undefined, setUploadProgress), mediaType: "video",
            width: null, height: null, duration: null, publicId: null }
        : await uploadToCloudinary(imageFile!, setUploadProgress);
      
      const record = {
        title,
        description,
        image_url: upload.secureUrl,
        category_id: selectedCategory,
      };
      const completeRecord = {
        ...record,
        media_type: upload.mediaType,
        media_width: upload.width,
        media_height: upload.height,
        media_duration: upload.duration,
        cloudinary_public_id: upload.publicId,
      };
      let { error } = await supabase.from("portfolios").insert(hasMediaColumns ? completeRecord : record);
      const missingMetadataColumns = error && (error.code === "PGRST204" || error.code === "42703" || error.message.includes("media_type"));
      if (hasMediaColumns && missingMetadataColumns) {
        setHasMediaColumns(false);
        const fallback = await supabase.from("portfolios").insert(record);
        error = fallback.error;
      }

      if (error) throw error;
      toast({ title: "¡Publicado!", className: "bg-[#524F4A] text-white" });
      formRef.current?.reset();
      setLink("");
      setPreviewOpen(false);
      setResolved("");
      setLinkError("");
      setImageFile(null);
      setImagePreview(null);
      setUploadProgress(0);
      fetchPortfolios();
    } catch (error) {
      toast({
        title: "No se pudo publicar",
        description: error instanceof Error ? error.message : "Inténtalo nuevamente.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingItem) return;
    setIsSubmitting(true);

    const formData = new FormData(e.currentTarget);
    const updates = {
      title: formData.get("edit-name"),
      description: formData.get("edit-description"),
      category_id: formData.get("edit-category"),
    };

    try {
      const editLink = formData.get("edit-tiktok");
      const media = typeof editLink === "string" ? { image_url: await projectLink(editLink, formData, editingItem.image_url) } : {};
      const { error } = await supabase.from("portfolios").update({ ...updates, ...media }).eq("id", editingItem.id);

      if (!error) {
        toast({ title: "Cambios guardados", className: "bg-[#BB9E7A] text-white" });
        setIsEditDialogOpen(false);
        fetchPortfolios();
      } else {
        toast({ title: "No se pudieron guardar los cambios", description: error.message, variant: "destructive" });
      }
    } catch (error) {
      toast({
        title: "No se pudieron guardar los cambios",
        description: error instanceof Error ? error.message : "Inténtalo nuevamente.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("¿Estás seguro de eliminar este proyecto?")) return;
    const { error } = await supabase.from("portfolios").delete().eq("id", id);
    if (error) {
      toast({ title: "No se pudo eliminar", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Proyecto eliminado" });
    await fetchPortfolios();
  };

  return (
    <div className="space-y-12 pb-20">
      
      {/* FORMULARIO DE CREACIÓN (Mismo que antes) */}
      <m.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="bg-white rounded-[2.5rem] border border-[#DBD8D3]/50 shadow-sm overflow-hidden">
        <div className="p-8 border-b border-[#DBD8D3]/30 bg-[#DBD8D3]/5 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-[#524F4A] font-serif italic"> Proyecto</h2>
            <p className="text-xs text-slate-400 uppercase tracking-widest mt-1">Nuevo contenido visual</p>
          </div>
          <div className="h-12 w-12 bg-[#BB9E7A] rounded-2xl flex items-center justify-center text-white">
            <Plus size={24} />
          </div>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} className="p-8 grid grid-cols-1 lg:grid-cols-2 gap-12">
          <div className="space-y-6">
            <div className="space-y-2">
              <Label className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#524F4A]/60 ml-1">Título</Label>
              <Input name="name" aria-label="Título del proyecto" className="h-14 rounded-2xl border-[#DBD8D3] bg-[#DBD8D3]/10 focus:ring-[#BB9E7A]" required />
            </div>
            <div className="space-y-2">
              <Label className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#524F4A]/60 ml-1">Categoría</Label>
              <select aria-label="Categoría del proyecto" value={selectedCategory} onChange={(e) => setSelectedCategory(e.target.value)} className="w-full h-14 border border-[#DBD8D3] rounded-2xl px-5 bg-[#DBD8D3]/10">
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#524F4A]/60 ml-1">Descripción</Label>
              <Textarea name="description" aria-label="Descripción del proyecto" rows={4} className="rounded-2xl border-[#DBD8D3] bg-[#DBD8D3]/10" />
            </div>
            <Button type="submit" disabled={isSubmitting || (useLink && !resolved)} className="w-full h-14 rounded-2xl bg-[#524F4A] hover:bg-[#BB9E7A] text-white font-bold transition-[color,background-color,border-color,opacity,box-shadow,transform,filter] duration-500">
              {isSubmitting ? <><Loader2 className="mr-2 animate-spin" /> {useLink ? "Publicando…" : `Subiendo ${uploadProgress}%`}</> : "Publicar Proyecto"}
            </Button>
          </div>

          <div className="min-w-0 space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[#DBD8D3]/30 p-1">
              {[false, true].map(isLink => (
                <button key={String(isLink)} type="button" aria-pressed={useLink === isLink}
                  disabled={isSubmitting} onClick={() => { setUseLink(isLink); setPreviewOpen(false); }}
                  className="flex items-center justify-center gap-2 rounded-xl py-3 text-xs font-semibold text-[#524F4A] aria-pressed:bg-[#524F4A] aria-pressed:text-white">
                  {isLink ? <><TikTokIcon /> Enlace de TikTok</> : <><Upload size={16} /> Subir archivo</>}
                </button>
              ))}
            </div>
            {useLink ? (
              <div className="space-y-3">
                <Label htmlFor="tiktok">Enlace del video público</Label>
                <Input id="tiktok" type="url" required value={link} disabled={isSubmitting}
                  placeholder="https://www.tiktok.com/@usuario/video/…"
                  onChange={event => { setLink(event.target.value.trim()); setResolved(""); setLinkError(""); setPreviewOpen(false); }} />
                <p aria-live="polite" className={linkError ? "text-sm text-red-700" : "text-sm text-[#524F4A]"}>
                  {linkError || (link && !resolved ? "Comprobando enlace…" : "La galería mostrará una portada. El video se carga al abrir el proyecto.")}
                </p>
                <TikTokAttachment />
                {resolved && <Button type="button" variant="outline" onClick={() => setPreviewOpen(!previewOpen)}>
                  {previewOpen ? "Cerrar vista previa" : "Probar enlace de TikTok"}
                </Button>}
                {resolved && previewOpen && <div className="mx-auto h-[min(55dvh,480px)] max-w-[300px] overflow-hidden rounded-2xl">
                  <TikTokPlayer url={resolved} title="Vista previa" />
                </div>}
              </div>
            ) : (
              <div className="relative group border-2 border-dashed rounded-[2.5rem] flex items-center justify-center min-h-[350px] overflow-hidden border-[#DBD8D3] bg-[#DBD8D3]/5">
                {imagePreview ? (
                  <>
                    {imageFile?.type.startsWith("video/") ? (
                      <video src={imagePreview} autoPlay loop muted playsInline className="w-full h-full absolute inset-0 object-cover" />
                    ) : (
                      <img src={imagePreview} alt="Vista previa del proyecto" className="w-full h-full absolute inset-0 object-cover" />
                    )}
                    <div className="absolute inset-0 bg-[#524F4A]/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-sm">
                      <Button type="button" variant="destructive" onClick={() => {setImagePreview(null); setImageFile(null);}} className="rounded-full">
                        <X size={16} className="mr-2" /> Descartar
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="text-center p-12">
                    <Upload size={32} className="mx-auto mb-4 text-[#DBD8D3]" />
                    <p className="text-sm font-bold text-[#524F4A]">Seleccionar imagen o video corto</p>
                    <input type="file" aria-label="Seleccionar imagen o video del proyecto" accept="image/*,video/mp4,video/quicktime,video/webm" onChange={handleImageChange} className="absolute inset-0 opacity-0 cursor-pointer" />
                  </div>
                )}
              </div>
            )}
          </div>
        </form>
      </m.div>

      {/* GRID DE TRABAJOS */}
      <div className="space-y-8">
        <div className="flex items-end justify-between px-4">
          <h2 className="text-3xl font-bold text-[#524F4A] tracking-tighter flex items-center gap-3">Catálogo </h2>
          <span className="px-6 py-2 bg-[#524F4A] text-white rounded-full text-[10px] font-bold uppercase tracking-widest">{portfolios.length} Proyectos</span>
        </div>

        <div className="grid gap-8 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {portfolios.map((p) => (
            <div key={p.id} className="group bg-white rounded-[2.5rem] border border-[#DBD8D3]/40 overflow-hidden shadow-sm hover:shadow-2xl transition-[color,background-color,border-color,opacity,box-shadow,transform,filter] duration-700">
              <div className="relative aspect-[4/5] overflow-hidden">
                {parseTikTok(p.image_url)?.id || p.media_type === "video" ? (
                  <VideoCover url={p.image_url} />
                ) : (
                  <img src={getOptimizedUrl(p.image_url, 600)} loading="lazy" decoding="async" alt={p.title} className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-110" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#524F4A]/90 via-transparent to-transparent opacity-60 group-hover:opacity-100 transition-[color,background-color,border-color,opacity,box-shadow,transform,filter] duration-500" />
                
                <div className="absolute bottom-8 left-8 right-8 translate-y-4 group-hover:translate-y-0 transition-[color,background-color,border-color,opacity,box-shadow,transform,filter] duration-500">
                  <p className="text-[10px] text-[#BB9E7A] font-bold uppercase tracking-widest mb-2">{p.categories?.[0]?.name || "Concepto"}</p>
                  <h3 className="font-serif italic text-2xl text-white mb-6 leading-tight">{p.title}</h3>
                  <div className="flex gap-3 opacity-0 group-hover:opacity-100 transition-[color,background-color,border-color,opacity,box-shadow,transform,filter] duration-500 delay-100">
                    <Button 
                      type="button"
                      onClick={() => { setEditingItem(p); setIsEditDialogOpen(true); }}
                      className="flex-1 rounded-xl bg-white text-[#524F4A] hover:bg-[#BB9E7A] hover:text-white border-none h-11 font-bold text-xs uppercase tracking-widest"
                    >
                      <Pencil size={16} className="mr-2" /> Editar
                    </Button>
                    <Button 
                      type="button"
                      aria-label={`Eliminar ${p.title}`}
                      onClick={() => handleDelete(p.id)}
                      className="rounded-xl bg-white/10 backdrop-blur-md text-white hover:bg-red-500 border border-white/20 h-11 w-11 p-0"
                    >
                      <Trash2 size={18} />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* MODAL DE EDICIÓN */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="sm:max-w-[500px] max-h-[90dvh] rounded-[2.5rem] border-[#DBD8D3] bg-white p-0 overflow-y-auto shadow-2xl">
          <DialogHeader className="p-8 bg-[#524F4A] text-white">
            <DialogTitle className="text-2xl font-serif italic flex items-center gap-2">
              <Pencil size={20} className="text-[#BB9E7A]" /> Editar 
            </DialogTitle>
            <DialogDescription className="text-[#DBD8D3]/70 uppercase text-[10px] tracking-widest font-bold">
              Modifica los detalles del proyecto seleccionado
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUpdate} className="p-8 space-y-6">
            <div className="space-y-2">
              <Label className="text-[10px] font-bold uppercase tracking-widest text-[#524F4A]/60 ml-1">Nuevo Título</Label>
              <Input name="edit-name" aria-label="Nuevo título del proyecto" defaultValue={editingItem?.title} className="h-12 rounded-xl border-[#DBD8D3] focus:ring-[#BB9E7A]" required />
            </div>

            <div className="space-y-2">
              <Label className="text-[10px] font-bold uppercase tracking-widest text-[#524F4A]/60 ml-1">Categoría</Label>
              <select name="edit-category" aria-label="Nueva categoría del proyecto" defaultValue={editingItem?.category_id} className="w-full h-12 border border-[#DBD8D3] rounded-xl px-4 bg-[#DBD8D3]/5">
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            <div className="space-y-2">
              <Label className="text-[10px] font-bold uppercase tracking-widest text-[#524F4A]/60 ml-1">Descripción</Label>
              <Textarea name="edit-description" aria-label="Nueva descripción del proyecto" defaultValue={editingItem?.description} rows={4} className="rounded-xl border-[#DBD8D3] bg-[#DBD8D3]/5 resize-none" />
            </div>

            {editingItem && parseTikTok(editingItem.image_url)?.id && (
              <div className="space-y-2">
                <Label htmlFor="edit-tiktok">Enlace de TikTok</Label>
                <Input id="edit-tiktok" name="edit-tiktok" type="url" required defaultValue={parseTikTok(editingItem.image_url)?.url} />
                <TikTokAttachment existing={editingItem.image_url} />
              </div>
            )}
            <DialogFooter className="pt-4 flex gap-3">
              <Button type="button" variant="ghost" onClick={() => setIsEditDialogOpen(false)} className="rounded-xl font-bold text-xs uppercase tracking-widest text-slate-400">
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmitting} className="rounded-xl bg-[#BB9E7A] hover:bg-[#524F4A] text-white px-8 font-bold text-xs uppercase tracking-widest transition-[color,background-color,border-color,opacity,box-shadow,transform,filter] shadow-lg shadow-[#BB9E7A]/20">
                {isSubmitting ? <Loader2 className="animate-spin mr-2" size={16} /> : <Save size={16} className="mr-2" />}
                Guardar Cambios
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

    </div>
  );
};

export default AdminPortfolio;
