'use client';

import type { FontFamilyRecord } from '@/lib/shared/types';
import { Sheet } from '@/components/ui/Sheet';
import { FamilyDetail, FamilyHeader, type DetailPage } from '@/components/detail/FamilyDetail';
import type { Detent } from '@/components/ui/Sheet';

const DETENTS: Detent[] = ['large', 'medium'];

interface FamilySheetProps {
  open: boolean;
  onClose: () => void;
  family: FontFamilyRecord;
  page?: DetailPage;
}

export function FamilySheet({ open, onClose, family, page }: FamilySheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={family.name}
      header={<FamilyHeader family={family} page={page} />}
      detents={DETENTS}
      presentation="sheet"
      maxWidth={760}
      contentKey={family.id}
    >
      <FamilyDetail key={family.id} family={family} page={page} />
    </Sheet>
  );
}
