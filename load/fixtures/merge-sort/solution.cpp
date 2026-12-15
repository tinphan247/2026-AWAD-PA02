#include <iostream>
#include <vector>

// Stable merge sort written by hand, as the lab requires.
static void mergeSort(std::vector<long long>& a, std::vector<long long>& tmp, int lo, int hi) {
  if (hi - lo <= 1) return;
  int mid = lo + (hi - lo) / 2;
  mergeSort(a, tmp, lo, mid);
  mergeSort(a, tmp, mid, hi);
  int i = lo, j = mid, k = lo;
  while (i < mid && j < hi) tmp[k++] = (a[j] < a[i]) ? a[j++] : a[i++];
  while (i < mid) tmp[k++] = a[i++];
  while (j < hi) tmp[k++] = a[j++];
  for (int t = lo; t < hi; ++t) a[t] = tmp[t];
}

int main() {
  std::ios::sync_with_stdio(false);
  std::cin.tie(nullptr);
  int n;
  if (!(std::cin >> n)) return 0;
  std::vector<long long> a(n), tmp(n);
  for (auto& x : a) std::cin >> x;
  mergeSort(a, tmp, 0, n);
  for (int i = 0; i < n; ++i) std::cout << a[i] << (i + 1 < n ? ' ' : '\n');
  return 0;
}
