import React from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  rectSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  GripVertical,
  ArrowLeft,
  ArrowRight,
  Trash2,
  Film,
  Image as ImageIcon,
  Star,
} from 'lucide-react';

function SortableMediaItem({ item, index, total, onMove, onRemove }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 30 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative overflow-hidden rounded-2xl border bg-white transition ${
        isDragging
          ? 'border-[#1877f2] shadow-lg ring-2 ring-[#1877f2]/30'
          : 'border-[#dadde1]'
      }`}
    >
      {/* Cover Badge for 1st item */}
      {index === 0 && (
        <div className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-[#1877f2] px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
          <Star className="h-3 w-3 fill-current" />
          Cover (1)
        </div>
      )}
      {index > 0 && (
        <div className="absolute top-2 left-2 z-10 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-bold text-white">
          #{index + 1}
        </div>
      )}

      {/* Drag Handle */}
      <button
        type="button"
        {...attributes}
        {...listeners}
        title="ลากเพื่อจัดเรียง"
        className="absolute top-2 right-2 z-10 cursor-grab rounded-full bg-black/60 p-1.5 text-white hover:bg-black/80 active:cursor-grabbing"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </button>

      {/* Media Preview */}
      <div className="aspect-square w-full bg-[#1c1e21]">
        {item.type === 'video' ? (
          <video src={item.url} className="h-full w-full object-cover" muted />
        ) : (
          <img
            src={item.url}
            alt={item.name}
            className="h-full w-full object-cover"
          />
        )}
      </div>

      {/* Footer Controls (Accessible Left/Right + Remove) */}
      <div className="flex items-center justify-between gap-1 border-t border-[#dadde1] bg-[#f0f2f5]/70 px-2 py-1.5">
        <div className="flex items-center gap-1 truncate text-[11px] text-[#65676b]">
          {item.type === 'video' ? (
            <Film className="h-3 w-3 shrink-0 text-[#1877f2]" />
          ) : (
            <ImageIcon className="h-3 w-3 shrink-0 text-[#31a24c]" />
          )}
          <span className="truncate">{item.name}</span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(index, index - 1)}
            title="เลื่อนไปซ้าย/ขึ้น"
            className="rounded-lg p-1 text-[#65676b] hover:bg-white hover:text-[#050505] disabled:opacity-30"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(index, index + 1)}
            title="เลื่อนไปขวา/ลง"
            className="rounded-lg p-1 text-[#65676b] hover:bg-white hover:text-[#050505] disabled:opacity-30"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            title="ลบสื่อ"
            className="rounded-lg p-1 text-[#e41e3f] hover:bg-[#e41e3f]/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function MediaSortableGrid({ media, onChange }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const sorted = [...media].sort((a, b) => a.order - b.order);

  const reindex = (arr) => arr.map((item, idx) => ({ ...item, order: idx }));

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = sorted.findIndex((i) => i.id === active.id);
    const newIndex = sorted.findIndex((i) => i.id === over.id);
    onChange(reindex(arrayMove(sorted, oldIndex, newIndex)));
  };

  const handleMove = (from, to) => {
    if (to < 0 || to >= sorted.length) return;
    onChange(reindex(arrayMove(sorted, from, to)));
  };

  const handleRemove = (id) => {
    onChange(reindex(sorted.filter((i) => i.id !== id)));
  };

  if (sorted.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#dadde1] bg-[#f0f2f5]/50 py-8 text-center text-xs text-[#65676b]">
        ยังไม่มีรูปภาพหรือวิดีโอ — อัปโหลดได้ไม่จำกัดจำนวนไฟล์ แล้วลากจัดเรียงลำดับได้ทันที
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={sorted.map((i) => i.id)} strategy={rectSortingStrategy}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {sorted.map((item, idx) => (
            <SortableMediaItem
              key={item.id}
              item={item}
              index={idx}
              total={sorted.length}
              onMove={handleMove}
              onRemove={handleRemove}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
