'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api'
import { useAccount } from '@/contexts/account-context'
import Header from '@/components/layout/header'

type ContentPage = {
  id: string
  lineAccountId: string | null
  name: string
  description: string | null
  blocks: Array<Record<string, unknown>>
  isActive: boolean
  viewCount: number
  ogTitle: string | null
  ogDescription: string | null
  ogImageUrl: string | null
  publicUrl: string
  createdAt: string
  updatedAt: string
}

const starterBlocks = JSON.stringify([
  { type: 'heading', text: 'このプレゼントで分かること' },
  { type: 'text', text: '読み終わったあとに、自社で最初に試す業務を一つ決められるように設計しています。' },
  { type: 'bullets', items: ['最初に見るべき業務の選び方', '社内ルールで決める3つのこと', '7日間で小さく試す進め方'] },
  { type: 'cta', label: 'AI顧問室のセミナー案内を見る', url: 'https://example.com/' },
], null, 2)

const blockHelp = `[
  { "type": "heading", "text": "見出し" },
  { "type": "text", "text": "本文。改行も使えます。" },
  { "type": "bullets", "items": ["箇条書き1", "箇条書き2"] },
  { "type": "image", "url": "https://...", "alt": "画像の説明" },
  { "type": "quote", "text": "お客様の声", "author": "製造業・経営者" },
  { "type": "cta", "label": "次のコンテンツを見る", "url": "https://...", "style": "primary" }
]`

function asPage(value: Record<string, unknown>): ContentPage {
  return value as unknown as ContentPage
}

export default function ContentPagesPage() {
  const { selectedAccountId, selectedAccount } = useAccount()
  const [items, setItems] = useState<ContentPage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<ContentPage | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [form, setForm] = useState({
    name: '', description: '', blocksJson: starterBlocks, ogTitle: '', ogDescription: '', ogImageUrl: '', isActive: false,
  })

  const load = useCallback(async () => {
    if (!selectedAccountId) return
    setLoading(true)
    setError('')
    try {
      const res = await api.contentPages.list(selectedAccountId)
      if (res.success) setItems(res.data.map((x) => x as unknown as ContentPage))
      else setError(res.error)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'プレゼントページの読み込みに失敗しました')
    } finally {
      setLoading(false)
    }
  }, [selectedAccountId])

  useEffect(() => { void load() }, [load])

  const openNew = () => {
    setEditing(null)
    setForm({ name: '', description: '', blocksJson: starterBlocks, ogTitle: '', ogDescription: '', ogImageUrl: '', isActive: false })
    setFormError('')
  }

  const openEdit = (item: ContentPage) => {
    setEditing(item)
    setForm({
      name: item.name,
      description: item.description ?? '',
      blocksJson: JSON.stringify(item.blocks, null, 2),
      ogTitle: item.ogTitle ?? '',
      ogDescription: item.ogDescription ?? '',
      ogImageUrl: item.ogImageUrl ?? '',
      isActive: item.isActive,
    })
    setFormError('')
  }

  const save = async () => {
    if (!form.name.trim()) { setFormError('ページ名を入力してください'); return }
    let blocks: Array<Record<string, unknown>>
    try {
      const parsed = JSON.parse(form.blocksJson) as unknown
      if (!Array.isArray(parsed)) throw new Error()
      blocks = parsed as Array<Record<string, unknown>>
    } catch {
      setFormError('ブロックJSONが正しくありません')
      return
    }
    setSaving(true)
    setFormError('')
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        blocks,
        lineAccountId: selectedAccountId,
        isActive: form.isActive,
        ogTitle: form.ogTitle.trim() || null,
        ogDescription: form.ogDescription.trim() || null,
        ogImageUrl: form.ogImageUrl.trim() || null,
      }
      const res = editing
        ? await api.contentPages.update(editing.id, payload)
        : await api.contentPages.create(payload)
      if (!res.success) { setFormError(res.error); return }
      setEditing(null)
      await load()
    } catch (e) {
      setFormError(e instanceof Error ? e.message : '保存に失敗しました')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (item: ContentPage) => {
    if (!confirm(`「${item.name}」を削除しますか？閲覧ログも削除されます。`)) return
    try {
      await api.contentPages.delete(item.id)
      if (editing?.id === item.id) setEditing(null)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '削除に失敗しました')
    }
  }

  const copy = async (url: string) => {
    try { await navigator.clipboard.writeText(url) } catch { /* browser permission */ }
  }

  const accountName = useMemo(() => selectedAccount?.displayName || selectedAccount?.name || 'LINEアカウント', [selectedAccount])

  return (
    <div>
      <Header title="プレゼントページ" description="ローンチ用の無料コンテンツ、チェックリスト、事例ページを公開・計測します。" />
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm text-gray-500">対象アカウント</p>
            <p className="font-semibold text-gray-900">{accountName}</p>
          </div>
          <button onClick={openNew} className="px-4 py-2.5 rounded-lg bg-[#06C755] text-white text-sm font-semibold hover:opacity-90">
            ＋ 新しいプレゼントページ
          </button>
        </div>

        {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_460px] gap-6 items-start">
          <section className="space-y-3">
            {loading ? <div className="p-10 text-center text-gray-400 bg-white border rounded-xl">読み込み中...</div> : items.length === 0 ? (
              <div className="p-10 text-center text-gray-500 bg-white border rounded-xl">
                <p className="font-semibold text-gray-800 mb-2">プレゼントページはまだありません</p>
                <p className="text-sm">PLC1〜3の無料コンテンツや、7日間チェックリストをここから作れます。</p>
              </div>
            ) : items.map((item) => (
              <article key={item.id} className={`bg-white border rounded-xl p-5 ${editing?.id === item.id ? 'border-[#06C755] ring-1 ring-[#06C755]' : 'border-gray-200'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <h2 className="font-semibold text-gray-900">{item.name}</h2>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${item.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{item.isActive ? '公開中' : '下書き'}</span>
                    </div>
                    <p className="text-sm text-gray-500 line-clamp-2">{item.description || '説明なし'}</p>
                  </div>
                  <div className="text-right shrink-0"><p className="text-2xl font-bold text-gray-900">{item.viewCount}</p><p className="text-xs text-gray-400">閲覧数</p></div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button onClick={() => openEdit(item)} className="px-3 py-1.5 text-sm rounded-md border border-gray-300 hover:bg-gray-50">編集</button>
                  {item.isActive && <><a href={item.publicUrl} target="_blank" rel="noreferrer" className="px-3 py-1.5 text-sm rounded-md bg-green-50 text-green-700 hover:bg-green-100">ページを見る</a><button onClick={() => void copy(item.publicUrl)} className="px-3 py-1.5 text-sm rounded-md border border-gray-300 hover:bg-gray-50">URLをコピー</button></>}
                  <button onClick={() => void remove(item)} className="px-3 py-1.5 text-sm rounded-md text-red-600 hover:bg-red-50">削除</button>
                </div>
                <p className="mt-3 text-xs text-gray-400 break-all">{item.publicUrl}</p>
              </article>
            ))}
          </section>

          <section className="bg-white border border-gray-200 rounded-xl p-5 sticky top-4">
            <h2 className="font-semibold text-gray-900 mb-1">{editing ? 'プレゼントページを編集' : '新規プレゼントページ'}</h2>
            <p className="text-xs text-gray-500 mb-4">下書きで保存して、スマホ表示を確認してから公開できます。</p>
            <div className="space-y-3">
              <label className="block text-sm"><span className="font-medium text-gray-700">ページ名</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border-gray-300" placeholder="AI導入で失敗しない7日間チェックリスト" /></label>
              <label className="block text-sm"><span className="font-medium text-gray-700">説明</span><textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} className="mt-1 w-full rounded-lg border-gray-300" /></label>
              <label className="block text-sm"><span className="font-medium text-gray-700">本文ブロックJSON</span><textarea value={form.blocksJson} onChange={(e) => setForm({ ...form, blocksJson: e.target.value })} rows={15} className="mt-1 w-full rounded-lg border-gray-300 font-mono text-xs" /></label>
              <details className="text-xs text-gray-500"><summary className="cursor-pointer">使えるブロック形式</summary><pre className="mt-2 p-3 bg-gray-50 rounded-lg overflow-auto whitespace-pre-wrap">{blockHelp}</pre></details>
              <label className="block text-sm"><span className="font-medium text-gray-700">OGPタイトル</span><input value={form.ogTitle} onChange={(e) => setForm({ ...form, ogTitle: e.target.value })} className="mt-1 w-full rounded-lg border-gray-300" /></label>
              <label className="block text-sm"><span className="font-medium text-gray-700">OGP説明</span><input value={form.ogDescription} onChange={(e) => setForm({ ...form, ogDescription: e.target.value })} className="mt-1 w-full rounded-lg border-gray-300" /></label>
              <label className="block text-sm"><span className="font-medium text-gray-700">OGP画像URL</span><input value={form.ogImageUrl} onChange={(e) => setForm({ ...form, ogImageUrl: e.target.value })} className="mt-1 w-full rounded-lg border-gray-300" placeholder="https://..." /></label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="rounded border-gray-300 text-[#06C755]" /><span>公開する</span></label>
              {formError && <p className="text-sm text-red-600">{formError}</p>}
              <div className="flex gap-2 pt-2"><button onClick={() => void save()} disabled={saving} className="flex-1 px-4 py-2.5 rounded-lg bg-[#06C755] text-white text-sm font-semibold disabled:opacity-50">{saving ? '保存中...' : '保存する'}</button>{editing && <button onClick={() => setEditing(null)} className="px-4 py-2.5 rounded-lg border border-gray-300 text-sm">閉じる</button>}</div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

