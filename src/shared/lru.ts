/** How many posts a page remembers. A tab left on an endless feed all day
 *  sees tens of thousands; past this many the oldest are forgotten, and a
 *  forgotten post that scrolls back is simply judged again. */
export const KEEP = 2000

/** A Map that forgets its oldest entries past `cap`. Setting a key again
 *  makes it the newest. */
export class Lru<K, V> extends Map<K, V> {
  constructor(private readonly cap = KEEP) {
    super()
  }

  override set(key: K, value: V): this {
    super.delete(key)
    super.set(key, value)
    if (this.size > this.cap) this.delete(this.keys().next().value as K)
    return this
  }
}

/** A Set that forgets its oldest members past `cap`. */
export class LruSet<K> extends Set<K> {
  constructor(private readonly cap = KEEP) {
    super()
  }

  override add(key: K): this {
    super.delete(key)
    super.add(key)
    if (this.size > this.cap) this.delete(this.values().next().value as K)
    return this
  }
}
