#include <algorithm>
#include <cstdio>
#include <vector>

int main() {
  int n;
  if (std::scanf("%d", &n) != 1) return 0;
  std::vector<int> a(n);
  for (int i = 0; i < n; ++i) std::scanf("%d", &a[i]);
  std::sort(a.begin(), a.end());
  for (int i = 0; i < n; ++i) std::printf("%d%c", a[i], i + 1 == n ? '\n' : ' ');
  return 0;
}
