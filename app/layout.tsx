import './globals.css';
import type { Metadata } from 'next';
export const metadata: Metadata = {title:'JerseyTZ | Football starts here',description:'Discover football jerseys and collections.'};
export default function Layout({children}:{children:React.ReactNode}) {return <html lang="en"><body>{children}</body></html>}