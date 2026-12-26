// The clash search and the change desk share the same background workers, so only one of them may run at a time.
import { ChangeError } from '../sim/changes.ts';

export const SEARCH_RUNNING = 'The clash search is running. Cancel it, or wait until it ends, then try again.';
export const DESK_RUNNING = 'The change desk is running a test. Wait until it ends, or cancel it, then look for clashes.';
export class OneTest {
  private desk = 0; private search = 0;
  /** Called whenever either side starts or stops. */
  onChange: () => void = () => {};
  get deskBusy() { return this.desk > 0; }
  get searchBusy() { return this.search > 0; }
  /** A change desk test, a repair search or the crowd number. Refused while the clash search runs. */
  async forDesk<T>(work: () => Promise<T>): Promise<T> {
    if (this.search) throw new ChangeError(SEARCH_RUNNING);
    this.desk++; this.onChange();
    try { return await work(); } finally { this.desk--; this.onChange(); }
  }
  /** The clash search. Refused while the change desk, or another clash search, runs. */
  async forSearch<T>(work: () => Promise<T>): Promise<T> {
    if (this.desk) throw new ChangeError(DESK_RUNNING);
    if (this.search) throw new ChangeError(SEARCH_RUNNING);
    this.search++; this.onChange();
    try { return await work(); } finally { this.search--; this.onChange(); }
  }
}
