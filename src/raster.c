/* Depth-buffered triangle renderer for browsers which cannot create WebGL contexts.
   Inputs are the same indexed meshes, instance transforms and vertex colors as the GPU scene.
   Build: zig cc -target wasm32-freestanding -nostdlib -O3 -ffast-math src/raster.c
          -Wl,--no-entry -Wl,--export=draw -Wl,--export=clear -Wl,--export=param_ptr
          -Wl,--export=avatar_texture -Wl,--export=avatar_skin -Wl,--export=atelier_paint -Wl,--export=srgb_ptr -Wl,--export=leaf_paint -Wl,--export=lake_reflection -Wl,--export=ground_paint -Wl,--export=sky -Wl,--export=color_ptr -Wl,--export=lut_ptr -Wl,--export=__heap_base -Wl,--export-memory
          -o dist/world/raster.wasm */
typedef unsigned int U32;
typedef unsigned char U8;
#define CAP 1048576
#define VCAP 160000
static U32 pixels[CAP];
static float zbuf[CAP],gammaLut[2048];
typedef struct{float x,y,d,r,g,b,u,v,path,rock,bloom;} Vertex;
static Vertex verts[VCAP];
static int width,height;
static float params[48],srgbLinear[256];
static U32 *atelier;
static int atelierWidth,atelierHeight;
void atelier_paint(U32 *src,int w,int h){atelier=src;atelierWidth=w;atelierHeight=h;}
// Per-draw state for glTF base-colour textures and four-weight skinning.
static U32 *avatarMap;
static int avatarW,avatarH,avatarWrapS,avatarWrapT;
static float avatarAlphaTest,avatarUv[6];
static unsigned short *jointIndex;
static float *jointWeight,*jointPalette;
static int jointCount;
void avatar_texture(U32 *map,int w,int h,int wrapS,int wrapT,float alphaTest,
                    float xx,float xy,float yx,float yy,float dx,float dy){
 avatarUv[0]=xx;avatarUv[1]=xy;avatarUv[2]=yx;avatarUv[3]=yy;avatarUv[4]=dx;avatarUv[5]=dy;
 avatarMap=map;avatarW=w;avatarH=h;avatarWrapS=wrapS;avatarWrapT=wrapT;avatarAlphaTest=alphaTest;
}
void avatar_skin(unsigned short *index,float *weights,float *matrices,int count){
 jointIndex=index;jointWeight=weights;jointPalette=matrices;jointCount=count;
}
float *srgb_ptr(void){return srgbLinear;}
static float low(float a,float b){return a<b?a:b;}
static float high(float a,float b){return a>b?a:b;}
static float clampf(float v,float a,float b){return low(b,high(a,v));}
static float lerp(float a,float b,float t){return a+(b-a)*t;}
U32 *color_ptr(void){return pixels;}
float *param_ptr(void){return params;}
float *lut_ptr(void){return gammaLut;}
void clear(int w,int h){width=w;height=h;for(int i=0;i<w*h;i++){pixels[i]=0;zbuf[i]=0;}}
static float gamma(float n){return gammaLut[(int)clampf(n*1023,0,2047)];}
// Four prefiltered tiles per level. Texture channels are centred around 128,
 // so the painted marks inherit the local meadow, trail or cliff colour.
static U8 *paint;
static U32 *leaves,*reflected;
static int leafSize,mirrorW,mirrorH;
void leaf_paint(U32 *data,int size){leaves=data;leafSize=size;}
void lake_reflection(U32 *data,int w,int h){reflected=data;mirrorW=w;mirrorH=h;}
static float wave(float t){t=t-__builtin_floorf(t);float a=1-4*(t>.5f?1-t:t);return a*(1.5f-.5f*a*a);}
void ground_paint(U8 *data){paint=data;}
static float brush(int tile,float x,float y,int level){
 const int edge=256>>level;
 const int start=level==0?0:level==1?262144:level==2?327680:344064;
 const float scale=tile==1?.18f:tile==2?.255f:tile==3?.265f:.30f;
 float px=(x*scale+800)*edge,py=(y*scale+800)*edge;
 int ix=(int)px,iy=(int)py,mask=edge-1;
 float fx=px-ix,fy=py-iy;
 const U8 *src=paint+start+tile*edge*edge;
 int l=ix&mask,r=(ix+1)&mask,t=(iy&mask)*edge,b=((iy+1)&mask)*edge;
 return lerp(lerp(src[t+l],src[t+r],fx),lerp(src[b+l],src[b+r],fx),fy)/128.f;
}
static float atlasChannel(U32 a,U32 b,U32 c,U32 d,int shift,float fx,float fy){
 return lerp(lerp(srgbLinear[(a>>shift)&255],srgbLinear[(b>>shift)&255],fx),
             lerp(srgbLinear[(c>>shift)&255],srgbLinear[(d>>shift)&255],fx),fy);
}
static float litPaint(float base,float tex,float light,float weight){
 float linear=tex*light;
 if(weight<.999f)linear=lerp(srgbLinear[(int)clampf(base+.5f,0,255)],linear,weight);
 return gamma(linear);
}
static float wrapUv(float x,int mode){
 if(!mode)return clampf(x,0,1);
 if(mode==1)return x-__builtin_floorf(x);
 x-=2*__builtin_floorf(x*.5f);
 return x>1?2-x:x;
}
// Projects one triangle with linearly interpolated lighting and reciprocal depth.
// World X/Z are perspective-correct for the meadow grain and water ripples.
static void tri(Vertex a,Vertex b,Vertex c,int mode,float alpha,float clock){
 float za=1/a.d,zb=1/b.d,zc=1/c.d;
 float ax=(.5f+.5f*a.x*za)*width,ay=(.5f-.5f*a.y*za)*height;
 float bx=(.5f+.5f*b.x*zb)*width,by=(.5f-.5f*b.y*zb)*height;
 float cx=(.5f+.5f*c.x*zc)*width,cy=(.5f-.5f*c.y*zc)*height;
 float abx=bx-ax,aby=by-ay,acx=cx-ax,acy=cy-ay,det=abx*acy-aby*acx;
 if(det<.09f&&det>-.09f)return;
 int x0=(int)high(0,low(ax,low(bx,cx))),x1=(int)low(width-1,high(ax,high(bx,cx))+.5f);
 int y0=(int)high(0,low(ay,low(by,cy))),y1=(int)low(height-1,high(ay,high(by,cy))+.5f);
 if(x1<x0||y1<y0)return;
 float id=1/det, dux=acy*id,duy=-acx*id,dvx=-aby*id,dvy=abx*id;
 float u0=(x0+.5f-ax)*dux+(y0+.5f-ay)*duy,v0=(x0+.5f-ax)*dvx+(y0+.5f-ay)*dvy;
 float dz1=zb-za,dz2=zc-za,dr1=b.r-a.r,dr2=c.r-a.r,dg1=b.g-a.g,dg2=c.g-a.g,db1=b.b-a.b,db2=c.b-a.b;
 float au=a.u*za,av=a.v*za,bu=b.u*zb-au,bv=b.v*zb-av,cu=c.u*zc-au,cv=c.v*zc-av;
 // Unpainted triangles in a character batch use the ordinary vertex-colour path.
 if(mode==6&&(!atelier||a.path+b.path+c.path<.001f))mode=0;
 for(int y=y0;y<=y1;y++,u0+=duy,v0+=dvy){
  float u=u0,v=v0;int k=y*width+x0;
  for(int x=x0;x<=x1;x++,k++,u+=dux,v+=dvx){
   if(u<-.0001f||v<-.0001f||u+v>1.0001f)continue;
   float z=za+u*dz1+v*dz2;if(z<zbuf[k])continue;
   float r=a.r+u*dr1+v*dr2,g=a.g+u*dg1+v*dg2,bcol=a.b+u*db1+v*db2,opacity=alpha;
   if(mode==2||mode==1){
    float wx=(au+u*bu+v*cu)/z,wz=(av+u*bv+v*cv)/z;
    if(mode==2){
     float swell=wave(wz*.29f+wx*.106f+clock*.14f),fine=wave(wz*1.3f+wx*.22f+clock*.32f+.16f*swell);
     if(reflected&&mirrorW>0){
      int rx=(int)clampf((1-(x+.5f)/width)*mirrorW+swell*1.45f,0,mirrorW-1);
      int ry=(int)clampf((y+.5f)/height*mirrorH+fine*.68f+swell*.94f,0,mirrorH-1);
      U32 ref=reflected[ry*mirrorW+rx];float f=.22f+.43f*(1-clampf(params[39]*z,0,1));
      r=lerp(r,(float)(ref&255),f);g=lerp(g,(float)((ref>>8)&255),f);bcol=lerp(bcol,(float)((ref>>16)&255),f);
     }
     float sparkle=high(0,(fine-.93f)*18)*high(0,swell-.24f)*16;
     r+=sparkle;g+=sparkle*.95f;bcol+=sparkle*.82f;
    }else if(paint&&z>.009f){
     int level=z>.115f?0:z>.06f?1:z>.027f?2:3;
     float trail=a.path+u*(b.path-a.path)+v*(c.path-a.path);
     float cliff=a.rock+u*(b.rock-a.rock)+v*(c.rock-a.rock);
     float flowers=a.bloom+u*(b.bloom-a.bloom)+v*(c.bloom-a.bloom);
     float shade=1;
     if(trail<.99f&&cliff<.99f){
      shade=brush(0,wx,wz,level);
      if(flowers>.03f)shade=lerp(shade,brush(3,wx+1.22f,wz+.83f,level),flowers);
     }
     if(cliff>.01f)shade=lerp(shade,brush(1,wx,wz,level),cliff);
     if(trail>.01f)shade=lerp(shade,brush(2,wx+.7f,wz+.7f,level),trail);
     float detail=1+.99f*(shade-1)*clampf((z-.009f)*92,0,1);r*=detail;g*=detail;bcol*=detail;
    }
   }
   if(mode==6){
    float tx=clampf((au+u*bu+v*cu)/z*atelierWidth-.5f,0,atelierWidth-1);
    float ty=clampf((1-(av+u*bv+v*cv)/z)*atelierHeight-.5f,0,atelierHeight-1);
    int ix=(int)tx,iy=(int)ty,right=ix+1<atelierWidth?ix+1:ix,lower=iy+1<atelierHeight?iy+1:iy;
    U32 p00=atelier[iy*atelierWidth+ix],p10=atelier[iy*atelierWidth+right];
    U32 p01=atelier[lower*atelierWidth+ix],p11=atelier[lower*atelierWidth+right];
    float fx=tx-ix,fy=ty-iy;
    float w=clampf(((1-u-v)*a.path*za+u*b.path*zb+v*c.path*zc)/z,0,1);
    float l=((1-u-v)*a.rock*za+u*b.rock*zb+v*c.rock*zc)/z;
    r=litPaint(r,atlasChannel(p00,p10,p01,p11,0,fx,fy),l*1.04f-.028f,w);
    g=litPaint(g,atlasChannel(p00,p10,p01,p11,8,fx,fy),l,w);
    bcol=litPaint(bcol,atlasChannel(p00,p10,p01,p11,16,fx,fy),l*.84f+.14f,w);
   }
   if(mode==7&&avatarMap){
    float tx=wrapUv((au+u*bu+v*cu)/z,avatarWrapS)*(avatarW-1);
    float ty=wrapUv((av+u*bv+v*cv)/z,avatarWrapT)*(avatarH-1);
    int ix=(int)tx,iy=(int)ty,xr=ix+1<avatarW?ix+1:ix,yb=iy+1<avatarH?iy+1:iy;
    U32 p00=avatarMap[iy*avatarW+ix],p10=avatarMap[iy*avatarW+xr];
    U32 p01=avatarMap[yb*avatarW+ix],p11=avatarMap[yb*avatarW+xr];
    float fx=tx-ix,fy=ty-iy;
    if(avatarAlphaTest>=0){
     opacity*=lerp(lerp(p00>>24,p10>>24,fx),lerp(p01>>24,p11>>24,fx),fy)/255.f;
     if(opacity<=.004f||opacity<avatarAlphaTest)continue;
     if(avatarAlphaTest>0)opacity=1;
    }
    r=gamma(r*atlasChannel(p00,p10,p01,p11,0,fx,fy));
    g=gamma(g*atlasChannel(p00,p10,p01,p11,8,fx,fy));
    bcol=gamma(bcol*atlasChannel(p00,p10,p01,p11,16,fx,fy));
    if(opacity<.995f){
     U32 old=pixels[k];
     float back=(old>>24)/255.f*(1-opacity),out=back+opacity;
     pixels[k]=((U32)(255*out+.5f)<<24)|((U32)((bcol*opacity+((old>>16)&255)*back)/out)<<16)
              |((U32)((g*opacity+((old>>8)&255)*back)/out)<<8)|(U32)((r*opacity+(old&255)*back)/out);
     continue;
    }
   }
   if(mode==5&&leaves){
    float tx=(au+u*bu+v*cu)/z,ty=(av+u*bv+v*cv)/z;
    int ix=(int)clampf(tx*leafSize,0,leafSize-1),iy=(int)clampf(ty*leafSize,0,leafSize-1);
    U32 pixel=leaves[iy*leafSize+ix];if((pixel>>24)<99)continue;
    r*=(pixel&255)/246.f;g*=((pixel>>8)&255)/246.f;bcol*=((pixel>>16)&255)/246.f;
   }
   if(mode==3){
    float uu=(au+u*bu+v*cu)/z-.5f,vv=(av+u*bv+v*cv)/z-.5f;
    float d2=(uu*uu+vv*vv)*4;if(d2>=1)continue;opacity*=1-d2;
   }else if(mode!=4&&alpha>.78f)zbuf[k]=z;
   if(opacity<.995f && pixels[k]){U32 old=pixels[k];r=lerp((float)(old&255),r,opacity);g=lerp((float)((old>>8)&255),g,opacity);bcol=lerp((float)((old>>16)&255),bcol,opacity);}
   pixels[k]=0xff000000u|((U32)clampf(bcol,0,255)<<16)|((U32)clampf(g,0,255)<<8)|(U32)clampf(r,0,255);
  }
 }
}
static Vertex blend(Vertex a,Vertex b,float t){Vertex k;float *out=&k.x,*x=&a.x,*y=&b.x;for(unsigned j=0;j<sizeof(Vertex)/sizeof(float);j++)out[j]=lerp(x[j],y[j],t);return k;}
void draw(float *pos,float *normal,float *col,float *uv,float *dep,U32 *indices,int nv,int nidx,int mode,float alpha,float clock){
 if(nv>VCAP||nv<3)return;float *m=params,*world=params+16;float r=params[32],g=params[33],b=params[34];
 for(int i=0;i<nv;i++){
  int k=i*3;float x=pos[k],y=pos[k+1],z=pos[k+2];Vertex *v=&verts[i];
  float nx=normal?normal[k]:0,ny=normal?normal[k+1]:0,nz=normal?normal[k+2]:0;
  if(jointCount){
   float px=0,py=0,pz=0,dx=0,dy=0,dz=0,total=0;
   for(int j=0;j<4;j++){
    int at=i*4+j,idx=jointIndex[at];float w=jointWeight[at];
    if(w<=0||idx>=jointCount)continue;
    float *b=jointPalette+idx*16;
    px+=w*(b[0]*x+b[4]*y+b[8]*z+b[12]);py+=w*(b[1]*x+b[5]*y+b[9]*z+b[13]);pz+=w*(b[2]*x+b[6]*y+b[10]*z+b[14]);
    dx+=w*(b[0]*nx+b[4]*ny+b[8]*nz);dy+=w*(b[1]*nx+b[5]*ny+b[9]*nz);dz+=w*(b[2]*nx+b[6]*ny+b[10]*nz);total+=w;
   }
   if(total>.00001f){x=px/total;y=py/total;z=pz/total;nx=dx;ny=dy;nz=dz;}
  }
  v->x=m[0]*x+m[4]*y+m[8]*z+m[12];v->y=m[1]*x+m[5]*y+m[9]*z+m[13];v->d=m[3]*x+m[7]*y+m[11]*z+m[15];
  v->path=v->rock=v->bloom=0;
  if(mode==1&&uv){v->path=uv[k];v->rock=uv[k+1];v->bloom=uv[k+2];}
  float colr=col?col[k]:1,colg=col?col[k+1]:1,colb=col?col[k+2]:1,l=1;
  if(normal&&params[35]<.5f){
   nx*=params[36];ny*=params[37];nz*=params[38];
   float xx=world[0]*nx+world[4]*ny+world[8]*nz,yy=world[1]*nx+world[5]*ny+world[9]*nz,zz=world[2]*nx+world[6]*ny+world[10]*nz;
   float inv=1/__builtin_sqrtf(high(.000001f,xx*xx+yy*yy+zz*zz));float sun=(-xx*.51f+yy*.76f-zz*.42f)*inv;
   l=.50f+.15f*yy*inv+.68f*high(0,sun);
   if(mode==6||mode==7){
    if(params[40]>.5f)sun=(-xx*.49f+yy*.68f+zz*.54f)*inv;
    float band=clampf((sun+.14f)*2.8f,0,1);
    l=.69f+.29f*band*band*(3-2*band)+.06f*yy*inv;
   }
  }
  v->r=gamma(r*colr*(l*1.04f-.028f));v->g=gamma(g*colg*l);v->b=gamma(b*colb*(l*.84f+.14f));
  if(mode==7){
   // Keep linear lighting for multiplication with the sampled sRGB texture.
   v->r=r*colr*(l*1.04f-.028f);v->g=g*colg*l;v->b=b*colb*(l*.84f+.14f);
   float u=uv?uv[2*i]:0,t=uv?uv[2*i+1]:0;
   v->u=avatarUv[0]*u+avatarUv[2]*t+avatarUv[4];v->v=avatarUv[1]*u+avatarUv[3]*t+avatarUv[5];continue;
  }
  if(mode==1||mode==2){v->u=world[0]*x+world[4]*y+world[8]*z+world[12];v->v=world[2]*x+world[6]*y+world[10]*z+world[14];}
  else if(mode==6){
   v->u=uv?uv[k]:0;v->v=uv?uv[k+1]:0;v->path=uv?uv[k+2]:0;v->rock=l;
  }
  else {v->u=uv?uv[i*2]:0;v->v=uv?uv[i*2+1]:0;}
  if(mode==2){float depth=dep?dep[i]:2,t=clampf(depth/6,0,1);v->r=lerp(100,38,t);v->g=lerp(207,157,t);v->b=lerp(185,178,t);if(depth<.42f){v->r+=35;v->g+=16;v->b+=19;}}
  float fog=clampf((v->d-45)*.00285f,0,.82f),amber=params[41],violet=params[42];
  if(amber+violet>.001f){
   v->r*=1+.085f*amber-.14f*violet;v->g*=1-.065f*amber-.24f*violet;v->b*=1-.15f*amber-.04f*violet;
  }
  v->r=lerp(v->r,131+76*amber+18*violet,fog);
  v->g=lerp(v->g,185-8*amber-44*violet,fog);
  v->b=lerp(v->b,203-48*amber-21*violet,fog);
 }
 for(int j=0;j+2<nidx;j+=3){
  U32 ia=indices?indices[j]:j,ib=indices?indices[j+1]:j+1,ic=indices?indices[j+2]:j+2;
  if(ia>=(U32)nv||ib>=(U32)nv||ic>=(U32)nv)continue;
  Vertex a=verts[ia],b=verts[ib],c=verts[ic];
  if((a.d<.12f&&b.d<.12f&&c.d<.12f)||(a.x< -a.d&&b.x< -b.d&&c.x< -c.d)||(a.x>a.d&&b.x>b.d&&c.x>c.d)||(a.y< -a.d&&b.y< -b.d&&c.y< -c.d)||(a.y>a.d&&b.y>b.d&&c.y>c.d))continue;
  if(mode==2&&dep&&dep[ia]<-.1f&&dep[ib]<-.1f&&dep[ic]<-.1f)continue;
  if(a.d>=.12f&&b.d>=.12f&&c.d>=.12f){tri(a,b,c,mode,alpha,clock);continue;}
  Vertex in[3]={a,b,c},out[4];int count=0;
  for(int k=0;k<3;k++){Vertex f=in[k],t=in[(k+1)%3];if(f.d>=.12f)out[count++]=f;
   if((f.d>=.12f)!=(t.d>=.12f))out[count++]=blend(f,t,(.12f-f.d)/(t.d-f.d));
  }
  if(count>=3)tri(out[0],out[1],out[2],mode,alpha,clock);if(count==4)tri(out[0],out[2],out[3],mode,alpha,clock);
 }
}

// Fill uncovered pixels from the same cylindrical panorama used by the WebGL sky
// shader. At high pitch the last scanline fades continuously into the zenith.
static float atan_small(float x){ return x*(.7853982f-(x-1.f)*(.2447f+.0663f*x)); }
static float angle(float y,float x){
 float a=x<0?-x:x,b=y<0?-y:y;
 float t=a>=b?atan_small(b/high(a,.00001f)):1.5707963f-atan_small(a/high(b,.00001f));
 if(x<0)t=3.14159265f-t;return y<0?-t:t;
}
// One colour lookup table per region blend keeps sky costs independent of the number of pixels.
static U8 skyTone[3][256];
static float previousAmber=-1,previousViolet=-1;
static void gradeSky(float amber,float violet){
 if(amber==previousAmber&&violet==previousViolet)return;
 previousAmber=amber;previousViolet=violet;
 const float warmScale[3]={1.30f,.76f,.54f},warmLight[3]={.10f,.030f,.010f};
 const float coolScale[3]={.36f,.24f,.53f},coolLight[3]={.035f,.015f,.065f};
 for(int c=0;c<3;c++)for(int n=0;n<256;n++){
  float paint=srgbLinear[n];paint=lerp(paint,paint*warmScale[c]+warmLight[c],amber);
  skyTone[c][n]=(U8)gamma(lerp(paint,paint*coolScale[c]+coolLight[c],violet));
 }
}
void sky(U32 *texture,int tw,int th,float halfY,float halfX){
 float *m=params;
 int graded=params[41]+params[42]>.001f;
 if(graded)gradeSky(params[41],params[42]);
 for(int y=0;y<height;y++){
  float ny=(1-2*((float)y+.5f)/height)*halfY;
  for(int x=0;x<width;x++){
   int k=y*width+x;U32 coverage=pixels[k]>>24;if(coverage==255)continue;
   float nx=(2*((float)x+.5f)/width-1)*halfX;
   float dx=m[0]*nx+m[4]*ny-m[8],dy=m[1]*nx+m[5]*ny-m[9],dz=m[2]*nx+m[6]*ny-m[10];
   float u=angle(dx,-dz)*.15915494f+.30f;u=u-__builtin_floorf(u);u=1-__builtin_fabsf(2*u-1);
   float elev=angle(dy,__builtin_sqrtf(dx*dx+dz*dz)),v=clampf(1-(elev+.181f)/.610f,0,1);
   int tx=(int)clampf(u*tw,0,tw-1),ty=(int)(v*(th-1));U32 c=texture[ty*tw+tx];
   float t=clampf((elev-.408f)*2.0f,0,.94f);t=t*t*(3-2*t);
   int r=(int)lerp(c&255,53,t),g=(int)lerp((c>>8)&255,130,t),b=(int)lerp((c>>16)&255,214,t);
   if(graded){r=skyTone[0][r];g=skyTone[1][g];b=skyTone[2][b];}
   if(coverage){
    float a=coverage/255.f;U32 old=pixels[k];
    r=(int)lerp(r,old&255,a);g=(int)lerp(g,(old>>8)&255,a);b=(int)lerp(b,(old>>16)&255,a);
   }
   pixels[k]=0xff000000u|(b<<16)|(g<<8)|r;
  }
 }
}
