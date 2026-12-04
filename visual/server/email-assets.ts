// Public, versioned images rendered from the website's icon components.
// This endpoint serves static files and has no database or account access.
import icons from "./email-icons.json" with {type:"json"};
import statusIcons from "./email-status-icons.json" with {type:"json"};
const files:Record<string,string>=icons;
Deno.serve(request=>{
 const match=new URL(request.url).pathname.match(/\/(v[12])\/([\w-]+\.png)$/);
 const version=match?.[1],name=match?.[2]??"";
 const source:Record<string,string>=version==='v2'?statusIcons:files;
 const asset=match&&Object.hasOwn(source,name)?source[name]:undefined;
 if(!asset)return new Response("Not found",{status:404});
 if(!["GET","HEAD"].includes(request.method))return new Response("Method not allowed",{status:405,headers:{Allow:"GET, HEAD"}});
 const headers={"Content-Type":"image/png","Cache-Control":"public, max-age=31536000, immutable","X-Content-Type-Options":"nosniff","Access-Control-Allow-Origin":"*",ETag:'"'+version+'-'+name+'"'};
 if(request.headers.get("If-None-Match")===headers.ETag)return new Response(null,{status:304,headers});
 return new Response(request.method==="HEAD"?null:Uint8Array.from(atob(asset),character=>character.charCodeAt(0)),{headers});
});
