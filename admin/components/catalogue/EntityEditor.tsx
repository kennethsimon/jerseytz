'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { categories, jerseyTypes } from '../../lib/commerce';
import { collectionProducts, conditionFields, productLeague, slugify, type Brand, type Catalogue, type Condition, type LeagueRecord, type ManagedCollection, type Module, type Team } from '../../lib/catalogue/model';
import { Amount, Check, Field, Section, StatusSelect, Thumbnail } from './Controls';
import { MediaEditor, moved } from './MediaEditor';
import { SeoPreview } from './ProductEditor';

export type EditableEntity = ManagedCollection | Team | LeagueRecord | Brand;

export function freshEntity(module: Exclude<Module,'products'>, id:string): EditableEntity {
  const base = { id, slug:'', name:'', description:'', status:'draft' as const, updatedAt:null };
  if (module === 'collections') return { ...base, type:'manual', productIds:[], match:'all', conditions:[], visible:true, order:0, seoTitle:'', seoDescription:'' };
  if (module === 'teams') return { ...base, type:'club', shortName:'', country:'', leagueId:'', primaryColour:'', secondaryColour:'' };
  if (module === 'leagues') return { ...base, country:'', order:0 };
  return { ...base, website:'', order:0, visible:true };
}

const fields = { category:'Category', brand:'Brand', team:'Team', league:'League', season:'Season', jerseyType:'Jersey type', price:'Price (TZS)', tag:'Product tag' };

function CollectionsMembership({ collection, data, assets, change }: { collection:ManagedCollection; data:Catalogue; assets:string[]; change:(patch:Partial<ManagedCollection>)=>void }) {
  const [query,setQuery] = useState('');
  const matches = collectionProducts(collection,data);
  const options = data.products.filter(product => !collection.productIds.includes(product.id) && [product.name,product.season,product.edition].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const ruleOptions = {
    category: categories, jerseyType: jerseyTypes,
    brand: data.brands.map(row=>[row.id,row.name] as const), team:data.teams.map(row=>[row.id,row.name] as const),
    league:data.leagues.map(row=>[row.id,row.name] as const),
  };
  function setRule(index:number, patch:Partial<Condition>) {
    change({conditions:collection.conditions.map((row,i)=>i === index ? {...row,...patch}:row)});
  }
  return <Section title="Products" description={collection.type === 'manual' ? 'Pick jerseys and arrange their display order.' : 'Membership updates whenever a product matches these rules.'}>
    <Field label="Collection type"><select value={collection.type} onChange={event=>change({type:event.target.value as ManagedCollection['type']})}>
      <option value="manual">Manual</option><option value="automated">Automated</option>
    </select></Field>
    {collection.type === 'manual' ? <>
      <Field label="Find products to add"><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search by product or season"/></Field>
      {options.length ? <div className="catalog-picker" role="group" aria-label="Available products">{options.map(row=><div className="catalog-picker-row" key={row.id}>
        <Thumbnail media={row.media[0]} assets={assets}/><span>{row.name}<small>{row.season} · {row.status}</small></span>
        <button type="button" className="catalog-button" aria-label={`Add ${row.name} to collection`} onClick={()=>change({productIds:[...collection.productIds,row.id]})}><Plus size={15}/>Add</button>
      </div>)}</div> : <p className="catalog-muted">No unassigned products match.</p>}
      <h3>Selected products ({matches.length})</h3>
      {matches.map((row,index)=><div className="catalog-picker-row" key={row.id}>
        <Thumbnail media={row.media[0]} assets={assets}/><Link href={`/admin/products/${row.id}`}>{row.name}</Link>
        <div className="catalog-actions">
          <button className="admin-icon" type="button" aria-label={`Move ${row.name} up`} disabled={index===0} onClick={()=>change({productIds:moved(collection.productIds,index,-1)})}><ArrowUp size={15}/></button>
          <button className="admin-icon" type="button" aria-label={`Move ${row.name} down`} disabled={index===matches.length-1} onClick={()=>change({productIds:moved(collection.productIds,index,1)})}><ArrowDown size={15}/></button>
          <button className="admin-icon" type="button" aria-label={`Remove ${row.name} from collection`} onClick={()=>change({productIds:collection.productIds.filter(id=>id!==row.id)})}><Trash2 size={15}/></button>
        </div>
      </div>)}
    </> : <>
      <Field label="Match conditions"><select value={collection.match} onChange={event=>change({match:event.target.value as ManagedCollection['match']})}>
        <option value="all">All conditions</option><option value="any">Any condition</option>
      </select></Field>
      {collection.conditions.map((rule,index)=>{
        const options = ruleOptions[rule.field as keyof typeof ruleOptions];
        return <div className="catalog-rule" key={index}>
          <Field label="Condition field"><select value={rule.field} onChange={event=>setRule(index,{field:event.target.value as Condition['field'],value:'',operator:'is'})}>
            {conditionFields.map(field=><option key={field} value={field}>{fields[field]}</option>)}
          </select></Field>
          <Field label="Operator"><select value={rule.operator} onChange={event=>setRule(index,{operator:event.target.value as Condition['operator']})}>
            <option value="is">Is</option>{rule.field==='price'&&<><option value="at-least">At least</option><option value="at-most">At most</option></>}
          </select></Field>
          <Field label="Value">{options ? <select value={rule.value} onChange={event=>setRule(index,{value:event.target.value})} required>
            <option value="">Choose a value</option>{options.map(([id,label])=><option value={id} key={id}>{label}</option>)}
          </select> : <input type={rule.field==='price'?'number':'text'} min="0" step="1" required value={rule.value} maxLength={160} onChange={event=>setRule(index,{value:event.target.value})}/>}</Field>
          <button type="button" className="admin-icon" aria-label={`Remove condition ${index+1}`} onClick={()=>change({conditions:collection.conditions.filter((_,i)=>i!==index)})}><Trash2 size={16}/></button>
        </div>;
      })}
      <button className="catalog-button" type="button" disabled={collection.conditions.length>=24} onClick={()=>change({conditions:[...collection.conditions,{field:'category',operator:'is',value:'club'}]})}><Plus size={15}/>Add condition</button>
      <h3>Matching preview ({matches.length})</h3>
      {matches.length > 0 ? <ul className="catalog-associations">{matches.map(row=><li key={row.id}><Thumbnail media={row.media[0]} assets={assets}/><Link href={`/admin/products/${row.id}`}>{row.name}</Link><small>{row.status}</small></li>)}</ul> :
        <p className="catalog-muted">No products match these conditions.</p>}
    </>}
  </Section>;
}

export function EntityEditor({ area, record, assets, storefront, data, change }: {area:Exclude<Module,'products'>;record:EditableEntity;assets:string[];storefront:string;data:Catalogue;change:(next:EditableEntity)=>void}) {
  function update(patch:Partial<EditableEntity>) { change({...record,...patch} as EditableEntity); }
  const association = area==='teams'?'teamId':area==='brands'?'brandId':'leagueId';
  const associated = area==='collections' ? [] : data.products.filter(product=>association==='leagueId' ? productLeague(product,data)===record.id : product[association]===record.id);
  const assignedTeams = area==='leagues' ? data.teams.filter(team=>team.leagueId===record.id) : [];
  return <div className="catalog-editor-grid">
    <div className="catalog-form-main">
      <Section title="Details">
        <Field label={{teams:'Team name', brands:'Brand name', leagues:'League name',collections:'Collection name'}[area]}><input required maxLength={160} value={record.name} onChange={event=>
          update(!record.slug||record.slug===slugify(record.name)?{name:event.target.value,slug:slugify(event.target.value).slice(0,100).replace(/-$/,'')}:{name:event.target.value})}/></Field>
        <Field label="URL slug"><input required maxLength={100} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={record.slug} onChange={event=>update({slug:event.target.value})}/></Field>
        {'country' in record && <Field label="Country"><input required maxLength={100} value={record.country} onChange={event=>update({country:event.target.value})}/></Field>}
        {'shortName' in record && <>
          <div className="catalog-two">
            <Field label="Short name"><input maxLength={100} value={record.shortName} onChange={event=>update({shortName:event.target.value})}/></Field>
            <Field label="Team type"><select value={record.type} onChange={event=>update({type:event.target.value as Team['type'],leagueId:event.target.value==='national'?'':record.leagueId})}>
              <option value="club">Football club</option><option value="national">National team</option>
            </select></Field>
          </div>
          {record.type==='club'&&<Field label="League"><select value={record.leagueId} onChange={event=>update({leagueId:event.target.value})}>
            <option value="">No domestic league</option>{data.leagues.map(league=><option value={league.id} key={league.id}>{league.name}</option>)}
          </select></Field>}
          <div className="catalog-two">{(['primaryColour','secondaryColour'] as const).map((key,index)=><Field key={key} label={index===0?'Primary team colour (optional)':'Secondary team colour (optional)'} hint="Hex colour such as #E60032.">
            <input value={record[key]} placeholder="#RRGGBB" pattern="#[0-9A-Fa-f]{6}" maxLength={7} onChange={event=>update({[key]:event.target.value})}/>
          </Field>)}</div>
        </>}
        {'website' in record&&<Field label="Website (optional)"><input type="url" value={record.website} maxLength={500} onChange={event=>update({website:event.target.value})}/></Field>}
        <Field label="Description"><textarea rows={5} maxLength={10000} value={record.description} onChange={event=>update({description:event.target.value})}/></Field>
      </Section>
      <Section title={{teams:'Official crest or national flag',brands:'Brand logo',leagues:'League logo',collections:'Cover image'}[area]}>
        <MediaEditor images={record.image?[record.image]:[]} assets={assets} max={1} change={images=>update({image:images[0]})}/>
      </Section>
      {'conditions' in record&&<>
        <CollectionsMembership collection={record} data={data} assets={assets} change={update}/>
        <SeoPreview title={record.seoTitle} description={record.seoDescription} slug={record.slug} path="/shop/collection/" storefront={storefront}
          changeTitle={seoTitle=>update({seoTitle})} changeDescription={seoDescription=>update({seoDescription})}/>
      </>}
    </div>
    <aside className="catalog-form-side">
      <Section title="Publishing">
        <StatusSelect value={record.status} onChange={status=>update({status})}/>
        {'order' in record&&<Amount label="Display order" value={record.order} onChange={order=>update({order:order??NaN})}/>}
        {'visible' in record&&<Check label={area==='brands'?'Show in storefront brand section':'Visible on storefront'} checked={record.visible} onChange={visible=>update({visible})}/>}
        {'comingSoon' in record&&<Check label="Show as coming soon when draft" checked={!!record.comingSoon} onChange={comingSoon=>update({comingSoon})}/>}
      </Section>
      {record.id&&area!=='collections'&&<Section title="Relationships">
        <Link className="catalog-link" href={`/admin/products?${new URLSearchParams({[association]:record.id})}`}>View associated products ({associated.length})</Link>
        {associated.length>0&&<ul className="catalog-associations">{associated.slice(0,6).map(row=><li key={row.id}><Thumbnail assets={assets} media={row.media[0]}/><Link href={`/admin/products/${row.id}`}>{row.name}</Link></li>)}</ul>}
        {area==='leagues'&&<Link className="catalog-link" href={`/admin/teams?${new URLSearchParams({leagueId:record.id})}`}>View associated teams ({assignedTeams.length})</Link>}
      </Section>}
    </aside>
  </div>;
}
