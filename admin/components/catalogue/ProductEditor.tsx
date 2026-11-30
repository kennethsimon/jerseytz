'use client';

import { categories, formatPrice, jerseyTypes } from '../../lib/commerce';
import { collectionProducts, productLeague, slugify, type Catalogue, type ManagedProduct, type Personalization } from '../../lib/catalogue/model';
import { Amount, Check, Field, Section, StatusSelect } from './Controls';
import { MediaEditor } from './MediaEditor';
import { Variants } from './Variants';

export function SeoPreview({ title, description, slug, path, storefront, changeTitle, changeDescription }: {
  title:string; description:string; slug:string; path:string; storefront:string; changeTitle:(title:string)=>void; changeDescription:(description:string)=>void;
}) {
  return <Section title="Search engine listing">
    <div className="catalog-seo-preview"><span>{storefront}{path}{slug || 'your-slug'}</span><strong>{title || 'Page title'}</strong><p>{description || 'Meta description will appear here.'}</p></div>
    <Field label="Page title" hint={`${title.length} / 160 characters`}><input value={title} maxLength={160} onChange={event => changeTitle(event.target.value)} /></Field>
    <Field label="Meta description" hint={`${description.length} / 400 characters`}><textarea rows={3} value={description} maxLength={400} onChange={event => changeDescription(event.target.value)} /></Field>
  </Section>;
}

export function ProductEditor({ product, data, assets, storefront, change, assignments, assign }: { product:ManagedProduct; data:Catalogue; assets:string[]; storefront:string; change:(product:ManagedProduct)=>void; assignments:string[]; assign:(ids:string[])=>void }) {
  function update(patch: Partial<ManagedProduct>) { change({ ...product, ...patch }); }
  function printing(patch: Partial<Personalization>) { update({ personalization: { ...product.personalization, ...patch } }); }
  const print = product.personalization;
  const applicable = data.teams.filter(team => product.category === 'club' || product.category === 'national' ? product.category === team.type : true);
  const league = data.leagues.find(row => row.id === productLeague(product,data));
  const profit = product.cost === null ? null : product.price - product.cost;
  const input = (key: 'name'|'slug'|'type'|'season'|'edition'|'fit'|'material', label: string, required = false) => <Field label={label}>
    <input value={product[key]} maxLength={key === 'slug' ? 100 : 160} required={required} pattern={key === 'slug' ? '[a-z0-9]+(?:-[a-z0-9]+)*' : undefined}
      onChange={event => update(key === 'name' && (!product.slug || product.slug === slugify(product.name)) ?
        { name:event.target.value, slug:slugify(event.target.value).slice(0,100).replace(/-$/,'') } : { [key]:event.target.value })} />
  </Field>;
  return <div className="catalog-editor-grid">
    <div className="catalog-form-main">
      <Section title="Product information">
        {input('name','Product name',true)}
        <div className="catalog-two">{input('slug','URL slug',true)}{input('type','Product type')}</div>
        <Field label="Short description"><textarea rows={2} maxLength={500} value={product.shortDescription} onChange={event => update({shortDescription:event.target.value})}/></Field>
        <Field label="Full description"><textarea rows={5} maxLength={10000} value={product.description} onChange={event => update({description:event.target.value})}/></Field>
      </Section>
      <Section title="Product media" description="The first image appears on product cards.">
        <MediaEditor images={product.media} assets={assets} change={images => update({media:images})} />
      </Section>
      <Section title="Pricing" description="All prices are in Tanzanian shillings (TZS).">
        <div className="catalog-three">
          <Amount label="Selling price" value={product.price} onChange={price => update({price:price ?? NaN})}/>
          <Amount label="Compare-at price (optional)" value={product.compareAtPrice} onChange={compareAtPrice => update({compareAtPrice})} optional/>
          <Amount label="Cost per item (optional)" value={product.cost} onChange={cost => update({cost})} optional/>
        </div>
        {profit !== null && Number.isFinite(profit) && <p className="catalog-cost">Profit <strong>{formatPrice(profit)}</strong><span>Margin <strong>{product.price ? new Intl.NumberFormat('en',{style:'percent',maximumFractionDigits:1}).format(profit/product.price) : '—'}</strong></span></p>}
      </Section>
      <Section title="Jersey attributes">
        <div className="catalog-two">
          {input('season','Season')}{input('edition','Edition')}
          <Field label="Jersey type"><select value={product.jerseyType} onChange={event => update({jerseyType:event.target.value as ManagedProduct['jerseyType']})}>
            {jerseyTypes.map(([id,label]) => <option value={id} key={id}>{label}</option>)}
          </select></Field>
          {input('fit','Gender or fit')}{input('material','Material')}
        </div>
        <Field label="Care instructions"><textarea rows={3} value={product.care} maxLength={2000} onChange={event => update({care:event.target.value})}/></Field>
      </Section>
      <Section title="Size variants" description="Untracked sizes retain unverified stock."><Variants values={product.variants} slug={product.slug} change={variants => update({variants})} /></Section>
      <Section title="Jersey personalization">
        <Check label="Enable personalization" checked={print.enabled} onChange={enabled => printing({enabled})} />
        {print.enabled && <>
          <div className="catalog-actions"><Check label="Allow custom name" checked={print.allowName} onChange={allowName => printing({allowName})} />
            <Check label="Allow custom number" checked={print.allowNumber} onChange={allowNumber => printing({allowNumber})} /></div>
          <div className="catalog-two">
            <Amount label="Fee per jersey (TZS)" value={print.fee} onChange={fee => printing({fee:fee ?? NaN})}/>
            <Amount label="Maximum name length" value={print.maxNameLength} onChange={maxNameLength => printing({maxNameLength:maxNameLength ?? NaN})}/>
            <Amount label="Minimum number" value={print.minNumber} onChange={minNumber => printing({minNumber:minNumber ?? NaN})}/>
            <Amount label="Maximum number" value={print.maxNumber} onChange={maxNumber => printing({maxNumber:maxNumber ?? NaN})}/>
          </div>
          <Field label="Personalization instructions"><textarea rows={3} value={print.instructions} maxLength={2000} onChange={event => printing({instructions:event.target.value})}/></Field>
        </>}
      </Section>
      <SeoPreview title={product.seoTitle} description={product.seoDescription} slug={product.slug} path="/products/" storefront={storefront}
        changeTitle={seoTitle => update({seoTitle})} changeDescription={seoDescription => update({seoDescription})} />
    </div>
    <aside className="catalog-form-side">
      <Section title="Status">
        <StatusSelect value={product.status} onChange={status => update({status})} />
        <Check label="Show on storefront when active" checked={product.visible} onChange={visible => update({visible})}/>
      </Section>
      <Section title="Organization">
        <Field label="Category"><select value={product.category} onChange={event => {
          const category = event.target.value as ManagedProduct['category'];
          const team = data.teams.find(team => team.id === product.teamId);
          update({category, ...(team && (category === 'club' || category === 'national') && team.type !== category ? {teamId:''} : {})});
        }}>{categories.map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select></Field>
        <Field label="Team"><select value={product.teamId} onChange={event => update({teamId:event.target.value})}><option value="">Select a team</option>
          {applicable.map(team => <option key={team.id} value={team.id}>{team.name}{team.status === 'archived' ? ' (archived)' : ''}</option>)}</select></Field>
        {league && <p className="catalog-muted">League <strong>{league.name}</strong></p>}
        <Field label="Brand"><select value={product.brandId} onChange={event => update({brandId:event.target.value})}><option value="">Select a brand</option>
          {data.brands.map(brand => <option key={brand.id} value={brand.id}>{brand.name}{brand.status === 'archived' ? ' (archived)' : ''}</option>)}</select></Field>
        <Field label="Tags" hint="Separate tags with commas."><input value={product.tags.join(',')} maxLength={900} onChange={event => update({tags:event.target.value.split(',')})} onBlur={() => update({tags:[...new Set(product.tags.map(tag => tag.trim()).filter(Boolean))]})}/></Field>
      </Section>
      <Section title="Collections">
        <ProductCollections product={product} data={data} assignments={assignments} assign={assign} />
      </Section>
    </aside>
  </div>;
}

function ProductCollections({ product, data, assignments, assign }: { product:ManagedProduct; data:Catalogue; assignments:string[]; assign:(ids:string[])=>void }) {
  const candidate = { ...data, products: [...data.products.filter(row => row.id !== product.id), product] };
  const manual = data.collections.filter(collection => collection.type === 'manual');
  const matches = data.collections.filter(collection => collection.type === 'automated' && collectionProducts(collection,candidate).includes(product));
  return <>
    {!manual.length && !matches.length && <p className="catalog-muted">No collections currently match. Create a manual collection to assign this product.</p>}
    {manual.map(collection => <Check key={collection.id} label={collection.name} checked={assignments.includes(collection.id)}
      onChange={enabled=>assign(enabled?[...assignments, collection.id]:assignments.filter(id=>id!==collection.id))}/>)}
    {matches.map(collection => <p className="catalog-collection-label" key={collection.id}>{collection.name}<small>Automated</small></p>)}
  </>;
}
