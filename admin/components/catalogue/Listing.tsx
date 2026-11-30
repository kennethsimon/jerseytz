'use client';

import { useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpFromLine, Ellipsis, Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { categories, formatPrice, jerseyTypes } from '../../lib/commerce';
import { collectionProducts, inventory, isPublished, moduleTitles, productLeague, type Catalogue, type ManagedProduct, type Module, type Status } from '../../lib/catalogue/model';
import { deletionReason } from '../../lib/catalogue/validate';
import { ConfirmDialog, Field, PageHeading, StatusMark, statusLabels, Thumbnail } from './Controls';
import { catalogUpdate, duplicateRecord, editPath, type RecordValue, type RequestSave } from './Workspace';

const descriptions: Record<Module,string> = {
  products:'Manage your jerseys, product variants and storefront availability.',
  collections:'Manage how jerseys are grouped and discovered across your storefront.',
  teams:'Manage club and national team identities and their catalogue relationships.',
  leagues:'Organize competitions and the clubs that belong to them.',
  brands:'Manage apparel brands and their visibility on the storefront.',
};
const names: Record<Module,string> = {products:'product',collections:'collection',teams:'team',leagues:'league',brands:'brand'};
const formatDate = new Intl.DateTimeFormat('en-TZ',{dateStyle:'medium',timeZone:'Africa/Dar_es_Salaam'});
const collator = new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const statusOptions = Object.entries(statusLabels);
const typeOptions = [['club','Football clubs'],['national','National teams']] as const;
const stockOptions = [['available','Available'],['low','Low stock'],['out','Out of stock'],['unverified','Unverified stock']] as const;
type Option = readonly [string,string];
type Filter = {key:string;label:string;options?:readonly Option[]};
type Action = 'publish'|'draft'|'archive'|'delete'|'duplicate'|'assign';
type Column = { id:string; title:string; sort?:(row:RecordValue)=>string|number; cell:(row:RecordValue)=>ReactNode };

function byId<T extends {id:string;name:string}>(items:readonly T[], id:string) {
  return items.find(item=>item.id===id)?.name ?? '';
}

function filtersFor(area: Module, data: Catalogue): Filter[] {
  const status = {key:'status',label:'Status',options:statusOptions};
  const league = {key:'leagueId',label:'League',options:data.leagues.map(row=>[row.id,row.name] as const)};
  if (area==='products') return [status,
    {key:'category',label:'Category',options:categories}, league,
    {key:'teamId',label:'Team',options:data.teams.map(row=>[row.id,row.name] as const)},
    {key:'brandId',label:'Brand',options:data.brands.map(row=>[row.id,row.name] as const)},
    {key:'season',label:'Season',options:[...new Set(data.products.map(row=>row.season).filter(Boolean))].sort().reverse().map(season=>[season,season])},
    {key:'jerseyType',label:'Jersey type',options:jerseyTypes}, {key:'stock',label:'Stock availability',options:stockOptions},
    {key:'min',label:'Minimum price (TZS)'},{key:'max',label:'Maximum price (TZS)'},
  ];
  if (area==='teams') return [status,{key:'type',label:'Team type',options:typeOptions},
    {key:'country',label:'Country',options:[...new Set(data.teams.map(row=>row.country))].sort().map(country=>[country,country])},league];
  if (area==='collections') return [status,{key:'type',label:'Collection type',options:[['manual','Manual'],['automated','Automated']]}];
  return [status];
}

function searchText(row: RecordValue, data: Catalogue) {
  return 'variants' in row ? [row.name,row.season,byId(data.teams,row.teamId),byId(data.brands,row.brandId),...row.variants.map(variant=>variant.sku)].join(' ')
    : [row.name,row.slug,'country' in row?row.country:'','leagueId' in row?byId(data.leagues,row.leagueId):''].join(' ');
}
function match(row: RecordValue, data: Catalogue, criteria: Record<string,string>) {
  return Object.entries(criteria).every(([key,value])=>{
    if (!value) return true;
    if ('variants' in row) {
      if (key==='leagueId') return productLeague(row,data)===value;
      if (key==='stock') return inventory(row).status===value;
      if (key==='min') return row.price>=Number(value);
      if (key==='max') return row.price<=Number(value);
    }
    return row[key as keyof typeof row]===value;
  });
}

function download(rows: ManagedProduct[]) {
  const blob=new Blob([JSON.stringify({format:'jerseytz-products-v1',products:rows},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url; link.download='jerseytz-products.json'; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function columnsFor(area:Module,data:Catalogue):Column[] {
  const status:Column = {id:'status',title:'Status',sort:row=>row.status,cell:row=><StatusMark status={row.status}/>};
  const date:Column = {id:'updated',title:'Updated',sort:row=>row.updatedAt??'',cell:row=>row.updatedAt?<time dateTime={row.updatedAt}>{formatDate.format(new Date(row.updatedAt))}</time>:'—'};
  const visibility:Column = {id:'visible',title:'Visibility',sort:row=>Number('visible' in row&&row.visible),cell:row=>
    row.status!=='active'&&'comingSoon' in row&&row.comingSoon&&row.status==='draft' ? 'Coming soon' :
      'visible' in row&&row.visible&&row.status==='active'?'Visible':'Hidden'};
  const type:Column = {id:'type',title:'Type',sort:row=>'type' in row?row.type:'',cell:row=>'type' in row?(({club:'Football club',national:'National team',manual:'Manual',automated:'Automated'} as Record<string,string>)[row.type]??row.type):'—'};
  const count:Column = {id:'count',title:'Products',sort:row=>{
    if ('conditions' in row) return collectionProducts(row,data).length;
    if ('leagueId' in row) return data.products.filter(product=>product.teamId===row.id).length;
    if ('country' in row) return data.products.filter(product=>productLeague(product,data)===row.id).length;
    return data.products.filter(product=>product.brandId===row.id).length;
  },cell:()=>null};
  count.cell=row=>count.sort!(row);
  if (area==='products') return [
    status,{id:'category',title:'Category',sort:row=>(row as ManagedProduct).category,cell:row=>categories.find(([id])=>id===(row as ManagedProduct).category)?.[1]},
    {id:'inventory',title:'Inventory',sort:row=>inventory(row as ManagedProduct).total,cell:row=>{
      const stock=inventory(row as ManagedProduct);
      return <span className="admin-status" data-tone={stock.status==='available'?'success':stock.status==='unverified'?'neutral':'warning'}><i aria-hidden="true"/>{stock.label}{stock.status!=='unverified'? ` · ${stock.total}` : ''}</span>;
    }},
    {id:'price',title:'Price',sort:row=>(row as ManagedProduct).price,cell:row=>formatPrice((row as ManagedProduct).price)},
    {id:'variants',title:'Variants',sort:row=>(row as ManagedProduct).variants.length,cell:row=>(row as ManagedProduct).variants.length},date,
  ];
  if (area==='collections') return [type,count,visibility,status,date];
  const country:Column = {id:'country',title:'Country',sort:row=>'country' in row?row.country:'',cell:row=>'country' in row?row.country:'—'};
  if (area==='teams') return [type,country,{id:'league',title:'League',sort:row=>'leagueId' in row?byId(data.leagues,row.leagueId):'',cell:row=>'leagueId' in row?byId(data.leagues,row.leagueId)||'—':'—'},count,status];
  if (area==='leagues') return [country,{id:'clubs',title:'Clubs',sort:row=>data.teams.filter(team=>team.leagueId===row.id).length,cell:row=>data.teams.filter(team=>team.leagueId===row.id).length},count,status];
  return [count,visibility,status];
}

export function CatalogListing({area,data,assets,storefront,feedback,pending,save}: {
  area:Module;data:Catalogue;assets:string[];storefront:string;feedback:ReactNode;pending:boolean;save:RequestSave;
}) {
  const parameters=useSearchParams();
  const [criteria,setCriteria]=useState<Record<string,string>>(()=>Object.fromEntries(filtersFor(area,data).flatMap(filter=>{
    const value=parameters.get(filter.key);
    return value && (filter.options ? filter.options.some(([key])=>key===value) : /^\d+$/.test(value)) ? [[filter.key,value]] : [];
  })));
  const [query,setQuery]=useState('');
  const [filterShown,showFilters]=useState(Object.keys(criteria).length>0);
  const [page,setPage]=useState(1);
  const [pageSize,setPageSize]=useState(10);
  const [sort,setSort]=useState({key:'name',descending:false});
  const [selected,setSelected]=useState<string[]>([]);
  const [action,setAction]=useState<{kind:Action;ids:string[]}>();
  const [assignment,setAssignment]=useState('');
  const [error,setError]=useState('');
  const file=useRef<HTMLInputElement>(null);
  const rows=data[area] as RecordValue[];
  const filters=filtersFor(area,data);
  const columns=columnsFor(area,data);
  const filtered=rows.filter(row=>match(row,data,criteria) && query.trim().toLowerCase().split(/\s+/).every(term=>searchText(row,data).toLowerCase().includes(term)));
  const getSort=sort.key==='name'?(row:RecordValue)=>row.name:columns.find(column=>column.id===sort.key)?.sort??(row=>row.name);
  const sorted=filtered.toSorted((a,b)=>{
    const first=getSort(a),second=getSort(b);
    return (typeof first==='number'&&typeof second==='number'?first-second:collator.compare(String(first),String(second)))*(sort.descending?-1:1);
  });
  const pages=Math.max(1,Math.ceil(sorted.length/pageSize));
  const current=Math.min(page,pages);
  const shown=sorted.slice((current-1)*pageSize,current*pageSize);
  const chips=filters.filter(filter=>criteria[filter.key]);
  const bulk=selected.filter(id=>rows.some(row=>row.id===id));
  const isProducts=area==='products';
  const singular=names[area];
  const createLabel=isProducts?'Add product':`Create ${singular}`;

  function filter(key:string,value:string) {
    setCriteria(previous=>({...previous,[key]:value})); setSelected([]); setPage(1);
  }
  function clear() { setCriteria({}); setQuery(''); setSelected([]); setPage(1); }
  function toggleSort(key:string) { setSort(previous=>({key,descending:previous.key===key?!previous.descending:false}));setPage(1); }
  function prepare(kind:Action, ids:string[]) { setError('');setAssignment(''); setAction({kind,ids}); }

  async function runAction() {
    if (!action) return;
    const ids=new Set(action.ids);
    let next=rows;
    const kind=action.kind;
    if (kind==='assign') {
      if (!assignment) return;
      if (await save({...data,collections:data.collections.map(row=>row.id===assignment&&row.type==='manual'
        ? {...row,productIds:[...new Set([...row.productIds,...ids])]}:row)},'Products assigned to collection.')) { setSelected([]);setAction(undefined); }
      return;
    }
    if (kind==='delete') {
      for (const id of ids) {
        const issue=deletionReason(data,area,id);
        if (issue) { setError(issue);setAction(undefined);return; }
      }
      next=rows.filter(row=>!ids.has(row.id));
    } else if (kind==='duplicate') {
      const row=rows.find(row=>ids.has(row.id));
      if (row) next=[...rows,duplicateRecord(area,row,data)];
    } else {
      const status:Status=kind==='archive'?'archived':kind==='publish'?'active':'draft';
      next=rows.map(row=>ids.has(row.id)?{...row,status}:row);
    }
    if (await save(catalogUpdate(data,area,next),`${ids.size} ${ids.size===1?singular:moduleTitles[area].toLowerCase()} ${({publish:'published',draft:'moved to draft',archive:'archived',delete:'deleted',duplicate:'duplicated'})[kind]}.`)) setSelected([]);
    setAction(undefined);
  }

  async function importProducts(candidate:File) {
    setError('');
    try {
      if (candidate.size>10*1024*1024) throw new Error('Choose a JSON export under 10 MB.');
      const payload=JSON.parse(await candidate.text());
      if (payload?.format!=='jerseytz-products-v1'||!Array.isArray(payload.products)||!payload.products.length) throw new Error('Choose a JerseyTZ product JSON export.');
      const combined=new Map(data.products.map(row=>[row.id,row]));
      for (const row of payload.products) {
        if (!row || typeof row.id!=='string') throw new Error('Every imported product needs an ID.');
        const old=combined.get(row.id);
        if (old?.slug && old.slug!==row.slug && Array.isArray(row.aliases)) row.aliases=[...new Set([...old.aliases,...row.aliases,old.slug])].filter(alias=>alias!==row.slug);
        combined.set(row.id,row);
      }
      await save({...data,products:Array.from(combined.values())},`Imported ${payload.products.length} product records.`);
    } catch (error) {setError(error instanceof SyntaxError?'Could not read this JSON file.':error instanceof Error?error.message:'Import failed.');}
  }
  const tabs: readonly Option[] = isProducts ? [['','All products'],...statusOptions] : area==='teams' ? [['','All teams'],...typeOptions] : [];
  const tabField=area==='teams'?'type':'status';
  const headingSort=(label:string,key:string)=><button type="button" onClick={()=>toggleSort(key)}>{label}{sort.key===key ? sort.descending?<ArrowDown size={12}/>:<ArrowUp size={12}/> : null}</button>;
  const actionLabels:Record<Action,string>={publish:'Publish',draft:'Move to draft',archive:'Archive',delete:'Delete',duplicate:'Duplicate',assign:'Assign to collection'};
  return <div className="catalog-listing">
    <PageHeading title={moduleTitles[area]} description={descriptions[area]} actions={<>
      {isProducts&&<>
        <input hidden type="file" ref={file} accept=".json,application/json" aria-label="Import product export" onChange={event=>{const picked=event.target.files?.[0];if(picked) void importProducts(picked);event.target.value='';}}/>
        <button type="button" className="catalog-button" title="Import a JerseyTZ product JSON export" disabled={pending} onClick={()=>file.current?.click()}><ArrowUpFromLine size={15}/>Import</button>
        <button type="button" className="catalog-button" title="Export products as JSON" disabled={!sorted.length} onClick={()=>download(sorted as ManagedProduct[])}><ArrowDownToLine size={15}/>Export</button>
      </>}
      <Link className="catalog-button catalog-primary" href={editPath(area,'new')}><Plus size={17}/>{createLabel}</Link>
    </>}/>
    {feedback}{error&&<p className="catalog-feedback catalog-alert" role="alert">{error}</p>}
    <section className="admin-panel catalog-table-panel" aria-label={moduleTitles[area]} aria-busy={pending}>
      {tabs.length>0&&<div className="catalog-tabs" role="group" aria-label={area==='teams'?'Team types':'Product statuses'}>
        {tabs.map(([value,label])=><button type="button" key={label} aria-pressed={(criteria[tabField]??'')===value} onClick={()=>filter(tabField,value)}>
          {label}<span>{value?rows.filter(row=>row[tabField as keyof typeof row]===value).length:rows.length}</span>
        </button>)}
      </div>}
      <div className="catalog-toolbar">
        <label className="catalog-search"><Search size={16} aria-hidden="true"/><span className="admin-sr-only">Search {moduleTitles[area].toLowerCase()}</span>
          <input type="search" placeholder={isProducts?'Search name, team, SKU, brand or season':`Search ${moduleTitles[area].toLowerCase()}`} value={query}
            onChange={event=>{setQuery(event.target.value);setSelected([]);setPage(1);}}/>
        </label>
        <button type="button" className="catalog-button" aria-expanded={filterShown} aria-controls="catalog-filters" onClick={()=>showFilters(!filterShown)}><SlidersHorizontal size={15}/>Filters{chips.length>0&&` · ${chips.length}`}</button>
      </div>
      {filterShown&&<div id="catalog-filters" className="catalog-filters">
        {filters.map(({key,label,options})=><Field key={key} label={label}>{options ?
          <select value={criteria[key]??''} onChange={event=>filter(key,event.target.value)}><option value="">All</option>{options.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>:
          <input type="number" min="0" step="1" value={criteria[key]??''} onChange={event=>filter(key,event.target.value)} placeholder="Any amount"/>}</Field>)}
      </div>}
      {chips.length>0&&<div className="catalog-chips" aria-label="Active filters">
        {chips.map(({key,label,options})=><button type="button" key={key} onClick={()=>filter(key,'')} aria-label={`Remove ${label} filter`}>{label} · {options?.find(([value])=>value===criteria[key])?.[1]??criteria[key]}<X size={13}/></button>)}
        <button type="button" className="catalog-link" onClick={clear}>Clear all</button>
      </div>}
      {bulk.length>0&&<div className="catalog-bulk">
        <strong>{bulk.length} selected</strong>
        {bulk.length<filtered.length&&<button type="button" className="catalog-button" onClick={()=>setSelected(filtered.map(row=>row.id))}>Select all {filtered.length} results</button>}
        <button type="button" className="catalog-link" onClick={()=>setSelected([])}>Clear selection</button>
        {(['publish','draft','assign','archive','delete'] as const).map(kind=><button type="button" key={kind} className="catalog-button" disabled={pending} onClick={()=>prepare(kind,bulk)}>{actionLabels[kind]}</button>)}
        <button type="button" className="catalog-button" onClick={()=>download(data.products.filter(row=>bulk.includes(row.id)))}>Export selected</button>
      </div>}
      {shown.length ? <div className="admin-table-scroll catalog-scroll" tabIndex={0} role="region" aria-label={`${moduleTitles[area]}, scrollable table`}>
        <table className="admin-table catalog-table">
          <caption className="admin-sr-only">{moduleTitles[area]}</caption>
          <thead><tr>
            {isProducts&&<th scope="col"><input type="checkbox" aria-label="Select products on this page" checked={shown.every(row=>bulk.includes(row.id))}
              onChange={event=>setSelected(previous=>event.target.checked?[...new Set([...previous,...shown.map(row=>row.id)])]:previous.filter(id=>!shown.some(row=>row.id===id)))}/></th>}
            <th scope="col" aria-sort={sort.key==='name'?sort.descending?'descending':'ascending':'none'}>{headingSort(area==='products'?'Product':singular[0].toUpperCase()+singular.slice(1),'name')}</th>
            {columns.map(column=><th scope="col" key={column.id} aria-sort={sort.key===column.id?sort.descending?'descending':'ascending':undefined}>{column.sort?headingSort(column.title,column.id):column.title}</th>)}
            <th scope="col"><span className="admin-sr-only">Actions</span></th>
          </tr></thead>
          <tbody>{shown.map(row=>{
            const product='variants' in row?row:undefined;
            const media=product?product.media[0]:'image' in row?row.image:undefined;
            const preview=product&&isPublished(product)?'/products/'+row.slug:'conditions' in row&&row.status==='active'&&row.visible?row.landing??'/shop/collection/'+row.slug:undefined;
            return <tr key={row.id} data-selected={bulk.includes(row.id)||undefined}>
              {isProducts&&<td><input type="checkbox" aria-label={`Select ${row.name}`} checked={bulk.includes(row.id)} onChange={event=>
                setSelected(previous=>event.target.checked?[...previous,row.id]:previous.filter(id=>id!==row.id))}/></td>}
              <th scope="row"><Link className="catalog-row-name" href={editPath(area,row.id)}><Thumbnail media={media} assets={assets}/>
                <span><strong>{row.name}</strong><small>{product?[product.season,product.edition].filter(Boolean).join(' · ')||product.slug:row.slug}</small></span></Link></th>
              {columns.map(column=><td key={column.id}>{column.cell(row)}</td>)}
              <td><details className="catalog-row-menu" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))event.currentTarget.open=false;}}
                onKeyDown={event=>{if(event.key==='Escape'){event.currentTarget.open=false;event.currentTarget.querySelector('summary')?.focus();}}}>
                <summary aria-label={`Actions for ${row.name}`}><Ellipsis size={18}/></summary>
                <div className="catalog-menu-items">
                  <Link href={editPath(area,row.id)}>Edit {singular}</Link>
                  {preview&&<a target="_blank" rel="noreferrer" href={storefront+preview}>Preview on storefront</a>}
                  {area==='teams'&&<Link href={`/admin/products?${new URLSearchParams({teamId:row.id})}`}>View products</Link>}
                  {area==='leagues'&&<><Link href={`/admin/teams?${new URLSearchParams({leagueId:row.id})}`}>View teams</Link><Link href={`/admin/products?${new URLSearchParams({leagueId:row.id})}`}>View products</Link></>}
                  {area==='brands'&&<Link href={`/admin/products?${new URLSearchParams({brandId:row.id})}`}>View products</Link>}
                  {(isProducts||area==='collections')&&<button type="button" onClick={()=>prepare('duplicate',[row.id])}>Duplicate</button>}
                  {isProducts&&<button type="button" onClick={()=>prepare(row.status==='active'?'draft':'publish',[row.id])}>{row.status==='active'?'Unpublish':'Publish'}</button>}
                  {row.status!=='archived'&&<button type="button" onClick={()=>prepare('archive',[row.id])}>Archive</button>}
                  <button type="button" className="catalog-text-danger" onClick={()=>prepare('delete',[row.id])}>Delete</button>
                </div>
              </details></td>
            </tr>;
          })}</tbody>
        </table>
      </div> : <div className="admin-empty catalog-empty">
        <strong>{rows.length?'No matching records':`No ${moduleTitles[area].toLowerCase()} yet`}</strong>
        <p>{rows.length?'Adjust the search or filters to see more records.':`Create your first ${singular} to get started.`}</p>
        {rows.length?<button type="button" className="catalog-button" onClick={clear}>Clear search and filters</button>:
          <Link className="catalog-button" href={editPath(area,'new')}>{createLabel}</Link>}
      </div>}
      <footer className="catalog-pagination">
        <span aria-live="polite">{pending?'Saving changes…':sorted.length?`${(current-1)*pageSize+1}–${Math.min(current*pageSize,sorted.length)} of ${sorted.length}`:'0 results'}</span>
        <label>Rows per page <select aria-label="Rows per page" value={pageSize} onChange={event=>{setPageSize(Number(event.target.value));setPage(1);}}>
          {[5,10,25,50].map(size=><option key={size}>{size}</option>)}</select></label>
        <div className="catalog-actions"><button className="catalog-button" type="button" disabled={current===1} onClick={()=>setPage(current-1)}>Previous</button>
          <button className="catalog-button" type="button" disabled={current===pages} onClick={()=>setPage(current+1)}>Next</button></div>
      </footer>
    </section>
    {action&&<ConfirmDialog title={actionLabels[action.kind]} action={actionLabels[action.kind]} danger={action.kind==='archive'||action.kind==='delete'}
      cancel={()=>setAction(undefined)} confirm={()=>void runAction()} pending={pending}>
      {action.kind==='assign'?<Field label="Manual collection"><select value={assignment} onChange={event=>setAssignment(event.target.value)}>
        <option value="">Choose a collection</option>{data.collections.filter(row=>row.type==='manual'&&row.status!=='archived').map(row=><option value={row.id} key={row.id}>{row.name}</option>)}
      </select></Field>:<p>{action.kind==='delete'?'Deletion is permanent. Active or referenced records must be resolved first.':`Apply this action to ${action.ids.length} selected record${action.ids.length===1?'':'s'}?`}</p>}
      {action.kind==='assign'&&!data.collections.some(row=>row.type==='manual'&&row.status!=='archived')&&<p>Create a manual collection before assigning products.</p>}
    </ConfirmDialog>}
  </div>;
}
