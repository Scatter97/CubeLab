// Finds face-turn algorithms for the F2L, COLL and ZBLL cases. Development only.
// Run it through scripts/training/generate-algorithms.mjs.
//
// It lists every short sequence from solved, groups the sequences that leave the
// same unsolved F2L behind, and joins each two of a group: undoing one and doing the
// other keeps the F2L and changes only the last layer (or only the front-right pair).
#include <bits/stdc++.h>
using namespace std; typedef unsigned char u8; typedef uint64_t u64;
struct St{u8 cp[8],co[8],ep[12],eo[12];};
static u8 M[18][40]; static const char*NM[18]={"U","U2","U'","R","R2","R'","F","F2","F'","D","D2","D'","L","L2","L'","B","B2","B'"};
static float W[18]={0.8,1.1,0.8, 1,1.35,1, 1.35,1.8,1.35, 1.5,1.9,1.5, 1.4,1.9,1.4, 2.6,3.2,2.6};
static St mv(const St&s,int m){St r;const u8*t=M[m];for(int i=0;i<8;i++){r.cp[i]=s.cp[t[i]];r.co[i]=(s.co[t[i]]+t[8+i])%3;}for(int i=0;i<12;i++){r.ep[i]=s.ep[t[16+i]];r.eo[i]=(s.eo[t[16+i]]+t[28+i])&1;}return r;}
struct Node{St s;u64 key;float c;u8 n;u8 p[9];};
static bool f2l; static vector<Node> N;
static u64 keyOf(const St&s){u64 h=1469598103934665603ULL;auto a=[&](int v){h=(h^(u64)(v+1))*1099511628211ULL;h^=h>>29;};
 for(int i=0;i<8;i++){bool k=f2l?(s.cp[i]>=5):(s.cp[i]>=4);a(k?s.cp[i]*3+s.co[i]:40);}
 for(int i=0;i<12;i++){int e=s.ep[i];bool k=f2l?(e>=4&&e!=8):(e>=4);a(k?e*2+s.eo[i]:(f2l?50:50+s.eo[i]));}return h;}
static void gen(const vector<int>&faces,int depth,const Node&n,int last,int last2){N.push_back(n);if(n.n==depth)return;
 for(int f:faces){if(n.n==0&&f==0)continue;if(f==last)continue; if(last>=0&&(f%3)==(last%3)&&f<last)continue; if(f==last2&&(f%3)==(last%3))continue;
  for(int t=0;t<3;t++){Node m=n;int x=f*3+t;m.s=mv(n.s,x);m.p[m.n++]=x;m.c+=W[x];gen(faces,depth,m,f,last);}}}
struct Sol{float c;string a;}; 
int main(int argc,char**argv){string dir=argv[1];f2l=string(argv[2])=="f2l";int top=atoi(argv[3]);
 {ifstream in(dir+"/moves.txt");for(int m=0;m<18;m++)for(int i=0;i<40;i++){int v;in>>v;M[m][i]=v;}}
 // face order in moves.txt: U R F D L B -> f%3 pairs opposite faces
 unordered_map<string,pair<int,int>> raw;{ifstream in(dir+(f2l?"/rawf2l.txt":"/raw.txt"));string r;int i,k;while(in>>r>>i>>k)raw[r]={i,k};}
 int nc=0;for(auto&x:raw)nc=max(nc,x.second.first+1);vector<vector<Sol>> best(nc);
 struct Run{vector<int>f;int d;};vector<Run> runs;
 for(int a=4;a<argc;a++){string s=argv[a];Run r;string fs="URFDLB";for(char c:s){if(isdigit(c))r.d=c-'0';else r.f.push_back(fs.find(c));}runs.push_back(r);}
 float limit=22;
 for(auto&run:runs){N.clear();Node z;for(int i=0;i<8;i++){z.s.cp[i]=i;z.s.co[i]=0;}for(int i=0;i<12;i++){z.s.ep[i]=i;z.s.eo[i]=0;}z.c=0;z.n=0;gen(run.f,run.d,z,-1,-1);
  for(auto&n:N)n.key=keyOf(n.s);vector<unsigned> ix(N.size());iota(ix.begin(),ix.end(),0);sort(ix.begin(),ix.end(),[&](unsigned a,unsigned b){return N[a].key<N[b].key||(N[a].key==N[b].key&&N[a].c<N[b].c);});
  u64 pairs=0;
  for(size_t i=0;i<ix.size();){size_t j=i;while(j<ix.size()&&N[ix[j]].key==N[ix[i]].key)j++;
   for(size_t a=i;a<j;a++)for(size_t b=i;b<j;b++){if(a==b)continue;const Node&p=N[ix[a]],&q=N[ix[b]];float c=p.c+q.c;if(c>limit)break;
     if(p.n&&q.n&&p.p[p.n-1]/3==q.p[q.n-1]/3)continue;pairs++;
     u8 cp[8],co[8],ep[12],eo[12];for(int k=0;k<8;k++){cp[q.s.cp[k]]=p.s.cp[k];co[q.s.cp[k]]=(p.s.co[k]+3-q.s.co[k])%3;}for(int k=0;k<12;k++){ep[q.s.ep[k]]=p.s.ep[k];eo[q.s.ep[k]]=p.s.eo[k]^q.s.eo[k];}
     char r[16];int l=0;
     if(f2l){int cpos=0,epos=0;for(int k=0;k<8;k++)if(cp[k]==4)cpos=k;for(int k=0;k<12;k++)if(ep[k]==8)epos=k;l=sprintf(r,"%d%d%d%d",cpos,co[cpos],epos,eo[epos]);}
     else{for(int k=0;k<4;k++)r[l++]='0'+cp[k];for(int k=0;k<4;k++)r[l++]='0'+co[k];for(int k=0;k<4;k++)r[l++]='0'+ep[k];r[l]=0;}
     auto it=raw.find(r);if(it==raw.end())continue;int ci=it->second.first,k=it->second.second;auto&B=best[ci];
     float cc=c+(k?0.4:0);if((int)B.size()>=top&&cc>=B.back().c)continue;
     // alg = U^k * Q * P^-1
     string s;if(k)s=string(NM[k-1])+" ";for(int x=0;x<q.n;x++)s+=string(NM[q.p[x]])+" ";for(int x=p.n-1;x>=0;x--){int m=p.p[x];s+=string(NM[m/3*3+2-m%3])+" ";}s.pop_back();
     bool dup=false;for(auto&o:B)if(o.a==s)dup=true;if(dup)continue;
     B.push_back({cc,s});sort(B.begin(),B.end(),[](const Sol&x,const Sol&y){return x.c<y.c||(x.c==y.c&&x.a<y.a);});if((int)B.size()>top)B.pop_back();}
   i=j;}
  int miss=0;double sum=0;for(auto&b:best){if(b.empty())miss++;else sum+=b[0].c;}
  fprintf(stderr,"nodes %zu pairs %llu missing %d avg %.2f\n",N.size(),(unsigned long long)pairs,miss,sum/(nc-miss));}
 for(int i=0;i<nc;i++)for(auto&s:best[i])printf("%d\t%.2f\t%s\n",i,s.c,s.a.c_str());}
