import { memo, useState } from 'react';
import type { NamedExoticComponent, ReactElement } from 'react';
import type { ThreadMessageProps } from '../../../react/messages/types';
import type { ThreadRow } from '../../../core/thread';
import Row from './Row';

type ListProps = Pick<ThreadMessageProps, 'currentEditId' | 'setCurrentEditId'> & {
  rows: ThreadRow[];
};

/**
 * Flat thread renderer. Rows are keyed by position, exactly the reconciliation
 * the recursive renderer relied on: message ids change across the streaming
 * lifecycle, while a row's position does not, so the streaming row keeps its
 * component instance and a sibling switch reuses the instances below it.
 *
 * The position is counted from the row the list first opened on: rows of an earlier page land
 * ahead of it, and count back from there, so the rows already on screen stay the same rows.
 */
function List({ rows, currentEditId, setCurrentEditId }: ListProps): ReactElement {
  const firstId = rows[0]?.message.messageId;
  const [opened, setOpened] = useState({ firstId, ahead: 0 });
  let { ahead } = opened;
  if (firstId !== opened.firstId) {
    const moved = rows.findIndex((row) => row.message.messageId === opened.firstId);
    ahead += Math.max(moved, 0);
    setOpened({ firstId, ahead });
  }
  return (
    <>
      {rows.map((row) => (
        <Row
          key={row.depth - ahead}
          row={row}
          currentEditId={currentEditId}
          setCurrentEditId={setCurrentEditId}
        />
      ))}
    </>
  );
}

const MemoizedList: NamedExoticComponent<ListProps> = memo(List);

export default MemoizedList;
