import { useCallback, useState } from 'react';
import { api, apiError } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { FilePreviewModal } from './FilePreviewModal';
import { RenameFileDialog } from './RenameFileDialog';
import { MoveFileDialog } from './MoveFileDialog';

/**
 * Hook pengelola dialog file (preview, rename, move, delete) + modal siap render.
 * Pakai `const fileDialogs = useFileDialogs({ onChanged });` lalu render `fileDialogs.dialogs`.
 */
export function useFileDialogs({ onChanged } = {}) {
  const toast = useToast();
  const [preview, setPreview] = useState(null);
  const [renameTarget, setRenameTarget] = useState(null);
  const [moveTarget, setMoveTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const notifyChanged = useCallback(
    (file) => {
      onChanged?.(file);
    },
    [onChanged],
  );

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/files/${deleteTarget.id}`);
      toast.success('File dihapus', deleteTarget.name);
      setDeleteTarget(null);
      notifyChanged();
    } catch (error) {
      toast.error('Gagal menghapus file', apiError(error));
    } finally {
      setDeleting(false);
    }
  };

  const dialogs = (
    <>
      <FilePreviewModal
        file={preview}
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        onRename={(file) => {
          setPreview(null);
          setRenameTarget(file);
        }}
        onMove={(file) => {
          setPreview(null);
          setMoveTarget(file);
        }}
        onDelete={(file) => {
          setPreview(null);
          setDeleteTarget(file);
        }}
      />
      <RenameFileDialog
        file={renameTarget}
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        onSaved={notifyChanged}
      />
      <MoveFileDialog
        file={moveTarget}
        open={Boolean(moveTarget)}
        onClose={() => setMoveTarget(null)}
        onSaved={notifyChanged}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Hapus file dari arsip?"
        description="File akan dihapus permanen dari penyimpanan server dan database."
        confirmLabel="Hapus file"
      >
        {deleteTarget ? (
          <div className="space-y-1">
            <p className="font-medium text-ink">{deleteTarget.name}</p>
            <p className="break-all font-mono text-[11px] text-muted">/{deleteTarget.relativePath}</p>
            <p className="pt-2 text-xs text-muted">Tindakan ini tidak dapat dibatalkan.</p>
          </div>
        ) : null}
      </ConfirmDialog>
    </>
  );

  return {
    preview,
    openPreview: setPreview,
    openRename: setRenameTarget,
    openMove: setMoveTarget,
    openDelete: setDeleteTarget,
    dialogs,
  };
}
